const requestCounts = new Map();

async function isRateLimited(ip) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (supabaseUrl && serviceKey) {
    try {
      const rpcHeaders = {
        'Content-Type': 'application/json',
        apikey: serviceKey,
      };
      if (!serviceKey.startsWith('sb_secret_')) {
        rpcHeaders.Authorization = `Bearer ${serviceKey}`;
      }

      const resp = await fetch(`${supabaseUrl}/rest/v1/rpc/verificar_rate_limit_api`, {
        method: 'POST',
        headers: rpcHeaders,
        body: JSON.stringify({
          p_chave: `groq:${String(ip).slice(0, 64)}`,
          p_max_req: 20,
          p_janela_segundos: 60,
        }),
      });
      if (resp.ok) {
        const permitido = await resp.json();
        return permitido === false;
      }
    } catch {
      // Fallback em memória caso a RPC ainda não esteja aplicada
    }
  }

  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 20;

  const userRequests = requestCounts.get(ip) || [];
  const validRequests = userRequests.filter(timestamp => now - timestamp < windowMs);

  if (validRequests.length >= maxRequests) {
    return true;
  }

  validRequests.push(now);
  requestCounts.set(ip, validRequests);
  return false;
}

function setCorsHeaders(req, res) {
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
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

async function verifySupabaseSession(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Token de autorização ausente ou malformatado.' };
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Token de autorização vazio.' };
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: 'Configuração do Supabase ausente no servidor.' };
  }

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'Sessão inválida ou expirada.' };
  }
  return { ok: true };
}

export default async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const authCheck = await verifySupabaseSession(req.headers.authorization);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error });
  }

  const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
  if (await isRateLimited(clientIp)) {
    return res.status(429).json({ error: 'Limite de requisições excedido. Por favor, aguarde um minuto.' });
  }

  const groqApiKey = process.env.GROQ_API_KEY || process.env.VITE_GROQ_API_KEY;
  if (!groqApiKey) {
    return res.status(500).json({ error: 'Chave GROQ_API_KEY não configurada no ambiente do servidor.' });
  }

  try {
    const { payload } = req.body || {};
    if (!payload) {
      return res.status(400).json({ error: 'Payload ausente' });
    }

    // Modelos oficiais de texto/chat da Groq que suportam saída JSON
    const supportedChatModels = [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'llama3-70b-8192',
      'llama3-8b-8192',
      'mixtral-8x7b-32768'
    ];

    let modelToUse = payload.model;
    if (!modelToUse || !supportedChatModels.includes(modelToUse)) {
      modelToUse = supportedChatModels[0];
    }

    let finalPayload = { ...payload, model: modelToUse };

    let response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${groqApiKey}`,
      },
      body: JSON.stringify(finalPayload),
    });

    let data = await response.json().catch(() => ({}));

    // Se falhar com qualquer erro de modelo ou formato JSON, tenta os modelos alternativos de chat
    if (!response.ok) {
      const errMsg = data?.error?.message || '';

      for (const fallbackModel of supportedChatModels) {
        if (fallbackModel === modelToUse) continue;

        const retryPayload = { ...payload, model: fallbackModel };
        const retryRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${groqApiKey}`,
          },
          body: JSON.stringify(retryPayload),
        });

        if (retryRes.ok) {
          data = await retryRes.json();
          return res.status(200).json(data);
        }
      }

      // Se continuar falhando por erro de sintaxe JSON ou response_format, faz nova tentativa sem a trava de response_format
      if (errMsg.includes('JSON') || errMsg.includes('response_format') || response.status === 400) {
        const { response_format, ...payloadWithoutFormat } = finalPayload;
        const retryNoFormat = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${groqApiKey}`,
          },
          body: JSON.stringify({
            ...payloadWithoutFormat,
            model: 'llama-3.3-70b-versatile'
          }),
        });

        if (retryNoFormat.ok) {
          data = await retryNoFormat.json();
          return res.status(200).json(data);
        }
      }
    }

    return res.status(response.status).json(data);
  } catch (error) {
    console.error('Erro na Vercel Function groq Proxy:', error);
    return res.status(500).json({ error: 'Erro interno ao processar requisição da IA: ' + (error.message || String(error)) });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = handler;
  module.exports.default = handler;
}
