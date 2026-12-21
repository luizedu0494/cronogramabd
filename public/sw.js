// Service Worker PWA (Offline App Shell + W3C Web Push API Nativa com VAPID)
const CACHE = 'cronolab-shell-v2';
const SHELL = ['/', '/index.html', '/manifest.json', '/logo192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(SHELL.map((url) => cache.add(url).catch(() => console.warn('SW: falha ao cachear', url))))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Nunca cachear Supabase/Groq
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/index.html'))
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) {
          const copia = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copia));
        }
        return res;
      }))
    );
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch (err) {
    payload = { title: 'CronoLab', body: event.data.text() };
  }

  const { title = 'CronoLab', body = '', data = {} } = payload;

  const options = {
    body,
    icon: '/logo192.png',
    badge: '/logo192.png',
    tag: data.tag || (data.id ? `notif-${data.id}` : 'cronolab-geral'),
    requireInteraction: data.urgente === true,
    data,
    actions: gerarAcoes(data.tipo),
    timestamp: data.dataAula ? new Date(data.dataAula).getTime() : Date.now(),
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

function gerarAcoes(tipo) {
  const mapa = {
    aula_adicionada:   [{ action: 'ver', title: '📅 Ver no Calendário' }],
    aula_editada:      [{ action: 'ver', title: '📅 Ver Alteração' }],
    aula_excluida:     [{ action: 'ver', title: '🗓 Ver Calendário' }],
    aprovacao_proposta:[{ action: 'ver_detalhes', title: '🔍 Detalhes' }],
    aviso_urgente:     [{ action: 'ver_aviso', title: '📢 Ver Aviso' }],
    lembrete_aula:     [{ action: 'ver', title: '📅 Ver Aula' }],
    evento_manutencao: [{ action: 'ver', title: '🔧 Ver Evento' }],
  };
  return mapa[tipo] ?? [{ action: 'ver', title: '🔗 Abrir CronoLab' }];
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { action } = event;
  const data = event.notification.data || {};

  const rotas = {
    ver:          `/calendario?aula=${data.aulaId ?? ''}`,
    ver_detalhes: `/gerenciar-aprovacoes?proposta=${data.aulaId ?? ''}`,
    ver_aviso:    `/avisos?aviso=${data.avisoId ?? ''}`,
  };

  const url = data.url || rotas[action] || '/';
  const hashUrl = url.startsWith('/#') || url.startsWith('http') ? url : `/#${url.startsWith('/') ? url : `/${url}`}`;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          client.postMessage({ tipo: 'navegar', rota: url });
          return;
        }
      }
      if (clients.openWindow) return clients.openWindow(hashUrl);
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.tipo === 'SKIP_WAITING') self.skipWaiting();
});
