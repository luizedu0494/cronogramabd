import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';
import webpush from 'npm:web-push@3.6.7';

interface NotificationRecord {
  id: string;
  destinatario_uid: string;
  tipo: string;
  titulo: string;
  corpo: string;
  prioridade?: string;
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

    // Buscar tokens e preferências do usuário em paralelo (Web VAPID e Mobile Expo)
    const [{ data: webSubs }, { data: mobileTokens }, { data: prefRow }] = await Promise.all([
      supabase.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_uid', uid).eq('ativo', true),
      supabase.from('push_tokens_mobile').select('expo_token').eq('user_uid', uid).eq('ativo', true),
      supabase
        .from('preferencias_notificacao')
        .select('receber_push, silencio_inicio, silencio_fim')
        .eq('user_uid', uid)
        .maybeSingle(),
    ]);

    const ehUrgente =
      notificacao.tipo === 'aviso_urgente' ||
      notificacao.tipo === 'laboratorio_desativado' ||
      notificacao.prioridade === 'urgente';
    const ehCritico =
      ehUrgente ||
      notificacao.tipo === 'lembrete_aula' ||
      notificacao.prioridade === 'alta';
    const emSilencio = !ehCritico && estaEmHorarioSilencio(prefRow?.silencio_inicio, prefRow?.silencio_fim);
    const podePush = (prefRow?.receber_push ?? true) && !emSilencio;

    const pushData = {
      id: notificacao.id,
      tag: `notif-${notificacao.id}`,
      tipo: notificacao.tipo,
      prioridade: notificacao.prioridade ?? 'normal',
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
    const entregasLog: Array<Record<string, any>> = [];

    if (emSilencio && (prefRow?.receber_push ?? true)) {
      entregasLog.push({
        notificacao_id: notificacao.id,
        canal: 'web_push',
        destino: uid,
        status: 'silenciado',
      });
    }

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
            .then(() => {
              entregasLog.push({
                notificacao_id: notificacao.id,
                canal: 'web_push',
                destino: sub.endpoint.slice(0, 180),
                status: 'enviado',
                http_status: 201,
              });
            })
            .catch(async (err: any) => {
              const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : null;
              if (statusCode === 404 || statusCode === 410) {
                entregasLog.push({
                  notificacao_id: notificacao.id,
                  canal: 'web_push',
                  destino: sub.endpoint.slice(0, 180),
                  status: 'token_invalido',
                  http_status: statusCode,
                  erro: err?.message?.slice(0, 300) || 'Subscription expirada',
                });
                await supabase
                  .from('push_subscriptions')
                  .update({ ativo: false, atualizado_em: new Date().toISOString() })
                  .eq('endpoint', sub.endpoint);
                return;
              }
              entregasLog.push({
                notificacao_id: notificacao.id,
                canal: 'web_push',
                destino: sub.endpoint.slice(0, 180),
                status: 'falha',
                http_status: statusCode,
                erro: err?.message?.slice(0, 300) || 'Erro Web Push',
              });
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
            const tokensMortos: string[] = [];

            tickets.forEach((ticket: any, idx: number) => {
              const token = mobileTokens[idx]?.expo_token;
              if (ticket?.status === 'ok') {
                entregasLog.push({
                  notificacao_id: notificacao.id,
                  canal: 'expo_push',
                  destino: token,
                  status: 'enviado',
                  http_status: res.status,
                });
              } else {
                const isDead = ticket?.details?.error === 'DeviceNotRegistered';
                if (isDead && token) tokensMortos.push(token);
                entregasLog.push({
                  notificacao_id: notificacao.id,
                  canal: 'expo_push',
                  destino: token,
                  status: isDead ? 'token_invalido' : 'falha',
                  http_status: res.status,
                  erro: ticket?.message || ticket?.details?.error || 'Erro Expo Push',
                });
              }
            });

            if (tokensMortos.length > 0) {
              await supabase
                .from('push_tokens_mobile')
                .update({ ativo: false, atualizado_em: new Date().toISOString() })
                .in('expo_token', tokensMortos);
            }
            return result;
          })
          .catch((err: any) => {
            entregasLog.push({
              notificacao_id: notificacao.id,
              canal: 'expo_push',
              destino: uid,
              status: 'falha',
              erro: err?.message?.slice(0, 300) || 'Erro de rede Expo',
            });
            console.error('Erro Expo Push:', err);
          })
      );
    }

    await Promise.allSettled(envios);

    if (entregasLog.length > 0) {
      await supabase.from('entregas_notificacao').insert(entregasLog).then(
        () => undefined,
        (err: any) => console.warn('Falha ao gravar entregas_notificacao:', err)
      );
    }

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
    hourCycle: 'h23',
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
