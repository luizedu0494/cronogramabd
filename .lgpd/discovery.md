# Discovery Reverso LGPD — CronoLab (`cronogramabd`)

> **Data:** 2026-12-18 | **Etapa:** L1 (`lgpd-legacy-retrofit`) | **Regime:** Controlador Padrão (IES)

## 1. Superfície de Dados Pessoais Identificada no Schema

Fonte: [supabase/full_schema.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/full_schema.sql) e [supabase/migrations/20260909_notificacoes_push.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/migrations/20260909_notificacoes_push.sql).

| Tabela | Dados pessoais / identificadores | Titulares | Observações técnicas |
| :--- | :--- | :--- | :--- |
| `public.users` | `uid`, `name`, `email`, `role`, `status`, `photo_url`, `telegram_chat_id`, `created_at` | Professores, técnicos, coordenadores | Identificação direta + vínculo de perfil e canal Telegram |
| `public.aulas` | `proposto_por_uid`, `proposto_por_nome`, `tecnicos[]`, `observacoes` | Professores, técnicos | `proposto_por_uid` usa `ON DELETE SET NULL`, mas `proposto_por_nome` e `tecnicos[]` permanecem em texto sem anonimização automática |
| `public.eventos_manutencao` | `criado_por_uid`, `criado_por_nome` | Coordenadores / equipe | `criado_por_nome` permanece em texto após eventual exclusão do usuário |
| `public.avisos` | `autor`, `criado_por` | Coordenadores | Campos de autoria em texto |
| `public.notificacoes` | `destinatario_uid`, `titulo`, `corpo`, `criada_em`, `lida_em` | Usuários autenticados | Histórico de notificações sem política automática de expurgo/retenção |
| `public.logs` | `type`, `payload` (JSONB), `collection`, `created_at` | Usuários / sistema | `payload` JSONB pode conter dados pessoais de ações; sem retenção configurada |
| `public.telegram_vinculos_pendentes` | `user_uid`, `codigo`, `created_at` | Usuários autenticados | Códigos de vinculação sem TTL/expiração automática no schema |
| `public.push_subscriptions` | `user_uid`, `endpoint`, `keys` / `p256dh`, `auth`, `user_agent` | Usuários autenticados | Identificadores de navegador/dispositivo para Web Push |
| `public.push_tokens_mobile` | `user_uid`, `push_token` / `expo_token`, `platform`, `device_name` | Usuários autenticados | Identificadores de dispositivo móvel (Capacitor/Expo) |
| `public.grupo_membros` | `grupo_id`, `user_uid` | Usuários autenticados | Associação de usuários a grupos |

## 2. Fluxos de Entrada, Saída e Terceiros (SDKs / APIs)

Fonte: [package.json](file:///c:/Users/Luiz/Documents/cronograma/package.json), [.env.example](file:///c:/Users/Luiz/Documents/cronograma/.env.example) e [api/](file:///c:/Users/Luiz/Documents/cronograma/api).

| Serviço / Terceiro | Uso observado no código | Dados envolvidos | Transferência internacional provável |
| :--- | :--- | :--- | :--- |
| **Supabase** | Banco PostgreSQL, Auth, Realtime, Edge Function `despachar-notificacao` | Todos os dados cadastrais, aulas, logs e tokens | Depende da região do projeto (EUA/UE/SA) — confirmar fora do repo |
| **Vercel** | Hospedagem frontend e Serverless Functions (`/api/*`) | Tráfego HTTP, IPs em logs (`x-forwarded-for` em `api/groq.js`), tokens | Sim (infraestrutura global / EUA) |
| **Groq (`api/groq.js`)** | Processamento de linguagem natural e importação de cronogramas | Prompts de usuários e textos de cronogramas enviados para IA | Sim (EUA) |
| **Brevo (`api/send-notification.js`)** | Envio de e-mails transacionais de designação | `email`, `name`, detalhes da aula e nome/e-mail do proponente | Sim (UE/França ou EUA) |
| **Firebase / Google (`api/auth-validate.js`, `api/save-push-token.js`, `.env.example`)** | Validação de ID Token, Firestore (`users`, `fcmTokens`) e FCM | `uid`, `email`, `displayName`, tokens FCM | Sim (EUA) |
| **Telegram Bot API (`api/telegram-webhook.js`)** | Envio de alertas para canal/chat configurado | Mensagens de agendamento/notificação | Sim (fora do Brasil) |
| **Expo Push (`despachar-notificacao/index.ts`)** | Envio de push notifications mobile | `expo_token`, título e corpo da notificação | Sim (EUA) |
| **Cloudinary (`.env.example`)** | Upload de imagens (`VITE_CLOUDINARY_CLOUD_NAME`) | Imagens enviadas (ex.: foto de perfil/anexos) | Sim (EUA/Global) |

## 3. Controles Já Endurecidos Nesta Sessão
- Políticas RLS permissivas (`USING (true)`) substituídas por menor privilégio em [20261218_harden_rls_policies.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/migrations/20261218_harden_rls_policies.sql) (já aplicada no banco).
- Endpoints `/api/groq`, `/api/telegram-webhook`, `/api/send-notification`, `/api/auth-validate` e Edge Function `despachar-notificacao` blindados com autenticação/segredo obrigatório e escape HTML.
- Chave `VITE_GROQ_API_KEY` removida do bundle do frontend.
