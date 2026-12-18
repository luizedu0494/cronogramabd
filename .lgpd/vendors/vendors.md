# Inventário de Terceiros e DPAs (`vendors.md`) — CronoLab

> **Etapa:** L5 (`lgpd-vendor-audit` + `lgpd-dpa`) | **Data:** 2026-12-18 | **Base:** Art. 39 LGPD

| Operador / Terceiro | Papel LGPD | Finalidade no CronoLab | Dados Compartilhados | Status DPA / Contrato | Ação Recomendada |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Supabase Inc.** | Operador | Banco PostgreSQL, Auth, Realtime, Edge Functions | Cadastro, aulas, logs, notificações, push tokens | Verificar/Aceitar DPA padrão Supabase | Confirmar região do projeto e arquivar DPA assinado |
| **Vercel Inc.** | Operador | Hospedagem web e Serverless Functions (`/api/*`) | Tráfego HTTP, IPs, payloads de requisições | Verificar/Aceitar DPA padrão Vercel | Arquivar DPA e revisar retenção de logs HTTP |
| **Groq Inc.** | Operador | Inferência LLM (`/api/groq`) | Prompts e textos de cronogramas | Verificar DPA / política de zero-retention de API | Confirmar não uso de dados para treinamento + minimizar PII nos prompts |
| **Brevo (Sendinblue)** | Operador | Envio de e-mails transacionais (`api/send-notification.js`) | `email`, `name`, dados da designação | Verificar/Aceitar DPA Brevo | Arquivar DPA e validar retenção de logs SMTP |
| **Google / Firebase** | Operador | Legado Auth/Firestore/FCM (`api/auth-validate.js`, `api/save-push-token.js`) | `uid`, `email`, `displayName`, tokens FCM | Verificar DPA Google Cloud/Firebase | Avaliar descontinuação se 100% migrado para Supabase |
| **Expo (650 Industries)** | Operador | Roteamento de Push Notifications Mobile | `expo_token`, título/corpo de notificação | Verificar Termos/DPA Expo | Evitar dados sensíveis ou PII excessivo no payload de push |
| **Telegram** | Operador / Canal terceiro | Envio de alertas para chat/grupo (`api/telegram-webhook.js`) | Mensagens operacionais e `telegram_chat_id` | Termos de serviço padrão (sem DPA corporativo típico) | Limitar mensagens a dados operacionais mínimos (evitar PII sensível) |
| **Cloudinary** | Operador | Upload/armazenamento de imagens | Imagens enviadas pela aplicação | Verificar DPA Cloudinary | Confirmar necessidade e configurar controle de acesso/retenção |
