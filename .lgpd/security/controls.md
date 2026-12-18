# Controles Técnicos de Segurança e Privacidade (`controls.md`)

> **Etapas:** F6–F8 (`lgpd-consent-schema`, `lgpd-encryption-keys`, `lgpd-audit-logging`) | **Data:** 2026-12-18

1. **Consentimento (Push & Telegram — Art. 7º, I):**
   - Web Push e Expo Push dependem de opt-in explícito e registram `criado_em` / `atualizado_em` / `ativo` em `push_subscriptions` e `push_tokens_mobile`.
   - Telegram depende de vinculação voluntária (`telegram_vinculos_pendentes` com expiração de 24h via `expurgar_dados_expirados_lgpd()`).
2. **Criptografia e Segredos (Art. 46):**
   - Trânsito: HTTPS/TLS obrigatório (Vercel + Supabase).
   - Segredos server-side (`GROQ_API_KEY`, `TELEGRAM_WEBHOOK_SECRET`, `MY_APP_SECRET_KEY`, `WEBHOOK_SECRET`, `BREVO_API_KEY`) isolados do bundle frontend.
   - Controle de acesso no banco: RLS de menor privilégio aplicada em [20261218_harden_rls_policies.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/migrations/20261218_harden_rls_policies.sql).
3. **Logs de Auditoria:**
   - Tabela `public.logs` protegida por RLS (inserção por autenticados, leitura exclusiva de coordenadores) e retenção limitada a 180 dias.
