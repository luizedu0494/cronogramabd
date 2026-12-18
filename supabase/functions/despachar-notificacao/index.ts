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
      supabase.from('preferencias_notificacao').select('receber_push, receber_telegram').eq('user_uid', uid).maybeSingle(),
    ]);

    const podePush = prefRow?.receber_push ?? true;
    const podeTelegram = prefRow?.receber_telegram ?? true;

    const pushData = {
      tipo: notificacao.tipo,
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
          webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            pushPayload
          ).catch((err: any) => console.error('Erro ao enviar Web Push:', err))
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
        }).then(res => res.json()).catch((err: any) => console.error('Erro Expo Push:', err))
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
