import crypto from 'node:crypto';
import dotenv from 'dotenv';
dotenv.config();

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req, res) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.ALLOWED_ORIGIN;
  const isAllowed =
    origin &&
    ((allowedOrigin && origin === allowedOrigin) ||
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
      /^http:\/\/localhost(:\d+)?$/i.test(origin));
  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Telegram-Bot-Api-Secret-Token');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const token = process.env.TELEGRAM_BOT_TOKEN || process.env.VITE_TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID || process.env.VITE_TELEGRAM_CHAT_ID;

  if (req.method === 'GET') {
    return res.status(200).json({
      status: 'online',
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method === 'POST') {
    try {
      const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
      if (!webhookSecret) {
        return res.status(500).json({ error: 'TELEGRAM_WEBHOOK_SECRET não configurada no servidor.' });
      }

      const headerSecret = req.headers['x-telegram-bot-api-secret-token'];
      const authHeader = req.headers['authorization'];
      const bearerSecret = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

      if (!safeEqual(headerSecret, webhookSecret) && !safeEqual(bearerSecret, webhookSecret)) {
        return res.status(401).json({ error: 'Acesso não autorizado ao webhook' });
      }

      const { mensagem } = req.body || {};

      if (!mensagem) {
        return res.status(400).json({ error: 'Parâmetro mensagem é obrigatório' });
      }

      if (!token || !chatId) {
        console.warn('Bot Token ou Chat ID do Telegram não configurados em variáveis de ambiente.');
        return res.status(500).json({ error: 'Credenciais do Telegram não configuradas no servidor.' });
      }

      const telegramUrl = `https://api.telegram.org/bot${token}/sendMessage`;
      const response = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: escapeHtml(mensagem),
          parse_mode: 'HTML',
        }),
      });

      const data = await response.json();
      if (!data.ok) {
        throw new Error(data.description || 'Erro ao enviar mensagem ao Telegram');
      }

      return res.status(200).json({ success: true, messageId: data.result?.message_id });
    } catch (err) {
      console.error('Erro no telegram-webhook handler:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: 'Método não permitido' });
}
