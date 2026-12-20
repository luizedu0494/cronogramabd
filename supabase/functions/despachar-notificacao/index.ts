import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';
import webpush from 'npm:web-push@3.6.7';

interface NotificationRecord {
  id: string;
  destinatario_uid: string;
  tipo: string;
  titulo: string;
  corpo: string;
  aula_id?: string;
  evento_id?: string;
  aviso_id?: string;
}

interface WebhookPayload {
  type: 'INSERT' | 'UPDATE';
  table: string;
  record: NotificationRecord;
}

function safeEqual(a: string | null, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

serve(async (req: Request) => {
  try {
    const webhookSecret = Deno.env.get('WEBHOOK_SECRET');
    if (!webhookSecret) {
      return new Response(JSON.stringify({ error: 'WEBHOOK_SECRET não configurada no servidor' }), { status: 500 });
    }

    const headerSecret = req.headers.get('x-webhook-secret');
    const authHeader = req.headers.get('authorization');
    const bearerSecret = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!safeEqual(headerSecret, webhookSecret) && !safeEqual(bearerSecret, webhookSecret)) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), { status: 401 });
    }

    const payload: WebhookPayload = await req.json();
    const notificacao = payload.record;

    if (!notificacao || !notificacao.destinatario_uid) {
      return new Response(JSON.stringify({ error: 'Payload de notificação inválido' }), { status: 400 });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const uid = notificacao.destinatario_uid;

    // Buscar tokens e preferências do usuário em paralelo (Web VAPID, Mobile Expo, Telegram)
    const [{ data: webSubs }, { data: mobileTokens }, { data: userRow }, { data: prefRow }] = await Promise.all([
      supabase.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_uid', uid).eq('ativo', true),
      supabase.from('push_tokens_mobile').select('expo_token').eq('user_uid', uid).eq('ativo', true),
      supabase.from('users').select('telegram_chat_id').eq('uid', uid).maybeSingle(),
      supabase
        .from('preferencias_notificacao')
        .select('receber_push, receber_telegram, silencio_inicio, silencio_fim')
        .eq('user_uid', uid)
        .maybeSingle(),
    ]);

    const ehUrgente = notificacao.tipo === 'aviso_urgente';
    const emSilencio = !ehUrgente && estaEmHorarioSilencio(prefRow?.silencio_inicio, prefRow?.silencio_fim);
    const podePush = (prefRow?.receber_push ?? true) && !emSilencio;
    const podeTelegram = (prefRow?.receber_telegram ?? true) && !emSilencio;

    const pushData = {
      id: notificacao.id,
      tag: `notif-${notificacao.id}`,
      tipo: notificacao.tipo,
      urgente: ehUrgente,
      url: resolverUrlNotificacao(notificacao),
      aulaId: notificacao.aula_id || null,
      eventoId: notificacao.evento_id || null,
      avisoId: notificacao.aviso_id || null,
    };

    const pushPayload = JSON.stringify({
      title: notificacao.titulo,
      body: notificacao.corpo,
      data: pushData,
    });

    const envios: Promise<any>[] = [];

    // 1. Web Push VAPID
    const vapidSubject = Deno.env.get('VAPID_SUBJECT');
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');

    if (podePush && vapidSubject && vapidPublicKey && vapidPrivateKey && webSubs && webSubs.length > 0) {
      webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
      for (const sub of webSubs) {
        envios.push(
          webpush
            .sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              pushPayload
            )
            .catch(async (err: any) => {
              if (err?.statusCode === 404 || err?.statusCode === 410) {
                await supabase
                  .from('push_subscriptions')
                  .update({ ativo: false, atualizado_em: new Date().toISOString() })
                  .eq('endpoint', sub.endpoint);
                return;
              }
              console.error('Erro ao enviar Web Push:', err);
            })
        );
      }
    }

    // 2. Mobile Expo Push (iOS / Android)
    if (podePush && mobileTokens && mobileTokens.length > 0) {
      const messages = mobileTokens.map((t: { expo_token: string }) => ({
        to: t.expo_token,
        title: notificacao.titulo,
        body: notificacao.corpo,
        data: pushData,
        sound: 'default',
        badge: 1,
        channelId: mapearCanalAndroid(notificacao.tipo),
      }));

      envios.push(
        fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept-Encoding': 'gzip, deflate',
          },
          body: JSON.stringify(messages),
        })
          .then(async (res) => {
            const result = await res.json();
            const tickets = Array.isArray(result?.data) ? result.data : [];
            const tokensMortos = tickets
              .map((ticket: any, idx: number) =>
                ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered'
                  ? mobileTokens[idx]?.expo_token
                  : null
              )
              .filter(Boolean);
            if (tokensMortos.length > 0) {
              await supabase
                .from('push_tokens_mobile')
                .update({ ativo: false, atualizado_em: new Date().toISOString() })
                .in('expo_token', tokensMortos);
            }
            return result;
          })
          .catch((err: any) => console.error('Erro Expo Push:', err))
      );
    }

    // 3. Telegram (se usuário vinculou chat_id e preferências permitem)
    const telegramBotToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (podeTelegram && telegramBotToken && userRow?.telegram_chat_id) {
      const escapeHtml = (t: string) =>
        String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const tgText = `<b>${escapeHtml(notificacao.titulo)}</b>\n${escapeHtml(notificacao.corpo)}`;
      envios.push(
        fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: userRow.telegram_chat_id,
            text: tgText,
            parse_mode: 'HTML',
          }),
        }).catch((err: any) => console.error('Erro Telegram Push:', err))
      );
    }

    await Promise.allSettled(envios);

    return new Response(JSON.stringify({ success: true, count: envios.length }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    console.error('Erro na Edge Function despachar-notificacao:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }
});

function mapearCanalAndroid(tipo: string): string {
  if (tipo.includes('designa') || tipo === 'aprovacao_proposta') return 'cronolab-designacoes';
  if (tipo.includes('aviso')) return 'cronolab-avisos';
  return 'cronolab-aulas';
}

function resolverUrlNotificacao(notificacao: NotificationRecord): string {
  if (notificacao.tipo === 'aprovacao_proposta') {
    return `/gerenciar-aprovacoes?proposta=${notificacao.aula_id ?? ''}`;
  }
  if (notificacao.tipo.startsWith('aviso')) {
    return `/avisos?aviso=${notificacao.aviso_id ?? ''}`;
  }
  if (notificacao.aula_id) {
    return `/calendario?aula=${notificacao.aula_id}`;
  }
  return '/';
}

function estaEmHorarioSilencio(inicio?: string | null, fim?: string | null): boolean {
  if (!inicio || !fim) return false;
  const agora = new Date();
  const maceioStr = agora.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Maceio',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [h, m] = maceioStr.split(':').map(Number);
  const [hi, mi] = inicio.slice(0, 5).split(':').map(Number);
  const [hf, mf] = fim.slice(0, 5).split(':').map(Number);
  if ([h, m, hi, mi, hf, mf].some(Number.isNaN)) return false;

  const atualMin = h * 60 + m;
  const iniMin = hi * 60 + mi;
  const fimMin = hf * 60 + mf;

  if (iniMin <= fimMin) {
    return atualMin >= iniMin && atualMin < fimMin;
  }
  return atualMin >= iniMin || atualMin < fimMin;
}
