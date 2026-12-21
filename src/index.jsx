// src/index.js
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css'; // Seu CSS global, se houver
import App from './App';
import reportWebVitals from './reportWebVitals'; // Opcional, para métricas de performance

// Importe o AuthProvider que você criou (se o caminho estiver correto)
import { AuthProvider } from './AuthContext'; 

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { Toaster, toast } from 'sonner';
import ErrorBoundary from './components/ErrorBoundary';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutos de cache padrão
      gcTime: 1000 * 60 * 60 * 12, // 12h para compatibilidade com persistQueryClient
      refetchOnWindowFocus: false,
    },
  },
});

const QUERIES_PUBLICAS_CACHEAVEIS = new Set([
  'laboratorios',
  'tipos-laboratorio',
  'cursos',
  'aulas-publicas',
]);

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (e) => {
    e.preventDefault();
    if (!window.sessionStorage.getItem('cronolab-chunk-reload')) {
      window.sessionStorage.setItem('cronolab-chunk-reload', '1');
      window.location.reload();
    }
  });

  try {
    const persister = createSyncStoragePersister({ storage: window.localStorage });
    persistQueryClient({
      queryClient,
      persister,
      maxAge: 1000 * 60 * 60 * 12, // 12h
      dehydrateOptions: {
        // LGPD: lista branca estrita de queries públicas
        shouldDehydrateQuery: (q) => QUERIES_PUBLICAS_CACHEAVEIS.has(String(q.queryKey?.[0])),
      },
    });
  } catch {
    // Ignora se localStorage estiver bloqueado
  }

  // Aviso de atualização do Service Worker (Q52)
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', async () => {
      try {
        let pediuAtualizar = false;
        const reg = await navigator.serviceWorker.register('/sw.js');
        reg.addEventListener('updatefound', () => {
          const novo = reg.installing;
          novo?.addEventListener('statechange', () => {
            if (novo.state === 'installed' && navigator.serviceWorker.controller) {
              toast('Nova versão disponível', {
                duration: Infinity,
                action: {
                  label: 'Atualizar',
                  onClick: () => {
                    pediuAtualizar = true;
                    novo.postMessage({ tipo: 'SKIP_WAITING' });
                  },
                },
              });
            }
          });
        });
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (pediuAtualizar) {
            pediuAtualizar = false;
            window.location.reload();
          }
        });
      } catch {
        // Ignora erro de registro SW
      }
    });
  }
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <App />
          <Toaster position="bottom-right" richColors />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

// Se você quiser começar a medir a performance no seu app, passe uma função
// para logar resultados (por exemplo: reportWebVitals(console.log))
// ou envie para um endpoint de analytics. Saiba mais: https://bit.ly/CRA-vitals
reportWebVitals();