# LGPD Privacy Engineering Status

**Projeto**: CronoLab (`cronogramabd`)
**Cenário**: C (Híbrido — sistema em produção com novas features em desenvolvimento)
**Enquadramento declarativo**: Controlador em **Regime Padrão** (IES / Centro Universitário — sem dispensa de pequeno porte ATPP)
**ECA Digital (Lei nº 15.211/2025)**: Não aplicável segundo triagem (login restrito a professores, técnicos e coordenadores; alunos consultam apenas em modo visitante sem cadastro)
**Início**: 2026-12-18
**Última atualização**: 2026-12-18
**Encarregado (DPO — Art. 41 LGPD / Res. CD/ANPD nº 18/2024)**: Pendente de designação formal e publicação de canal no sistema

## Escopo verificado vs. fora do repositório
- **Verificado no código**:
  - Schema PostgreSQL ([supabase/full_schema.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/full_schema.sql)), migrations ([20260909_notificacoes_push.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/migrations/20260909_notificacoes_push.sql), [20260910_backup_rls_constraints.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/migrations/20260910_backup_rls_constraints.sql), [20261218_harden_rls_policies.sql](file:///c:/Users/Luiz/Documents/cronograma/supabase/migrations/20261218_harden_rls_policies.sql))
  - Edge Function ([supabase/functions/despachar-notificacao/index.ts](file:///c:/Users/Luiz/Documents/cronograma/supabase/functions/despachar-notificacao/index.ts))
  - Endpoints Serverless Vercel ([api/](file:///c:/Users/Luiz/Documents/cronograma/api))
  - Dependências e variáveis ([package.json](file:///c:/Users/Luiz/Documents/cronograma/package.json), [.env.example](file:///c:/Users/Luiz/Documents/cronograma/.env.example))
- **Requer validação externa (jurídico / operações / cloud)**:
  - Designação formal do Encarregado (DPO) e publicação de canal de atendimento ao titular
  - Contratos/DPAs assinados com operadores e transferência internacional (Supabase, Vercel, Groq, Brevo, Firebase/Google, Cloudinary, Telegram, Expo)
  - Configurações de produção (variáveis de ambiente na Vercel/Supabase, retenção de backups e logs)

## Pipeline atual (C — Híbrido)
- [x] L0 — Setup `.lgpd/STATUS.md` e enquadramento
- [x] L1 — Discovery reverso e gap analysis priorizado (`.lgpd/discovery.md`, `.lgpd/gaps.md`) ⏸ **CHECKPOINT**
- [x] L2 — Data mapping reverso detalhado (`.lgpd/data-map.md`)
- [x] L3 — Base legal por atividade e LIAs (`.lgpd/legal-basis.md`)
- [x] L4 — Encarregado (DPO — Res. 18/2024) (`.lgpd/encarregado.md`)
- [x] L5 — Terceiros, DPAs e Transferência Internacional (`.lgpd/vendors/vendors.md`, `.lgpd/transfers/transfers.md`)
- [x] F6–F11 — Controles técnicos (consentimento, criptografia, logs, retenção/anonimização, DSAR, incidentes)
- [x] F12–F14 — ROPA, RIPD e Política de Privacidade ⏸ **CHECKPOINT**

## Artefatos gerados
- `.lgpd/STATUS.md` — atualizado em 2026-12-18
- `.lgpd/discovery.md` — concluído (L1) em 2026-12-18
- `.lgpd/gaps.md` — concluído (L1) em 2026-12-18
- `.lgpd/data-map.md` — concluído (L2) em 2026-12-18
- `.lgpd/legal-basis.md` — concluído (L3) em 2026-12-18
- `.lgpd/encarregado.md` — concluído (L4) em 2026-12-18
- `.lgpd/vendors/vendors.md` — concluído (L5) em 2026-12-18
- `.lgpd/transfers/transfers.md` — concluído (L5) em 2026-12-18
- `.lgpd/retention.md` — concluído (F9) em 2026-12-18
- `.lgpd/dsar/dsar-workflow.md` — concluído (F10) em 2026-12-18
- `.lgpd/security/controls.md` — concluído (F6–F8) em 2026-12-18
- `.lgpd/incidents/runbook.md` e `log.md` — concluído (F11) em 2026-12-18
- `.lgpd/ROPA.md` — minuta (F12) em 2026-12-18 ⏸ **CHECKPOINT**
- `.lgpd/RIPD/ripd-cronolab.md` — minuta (F13) em 2026-12-18 ⏸ **CHECKPOINT**
- `.lgpd/policies/privacy-policy-v1.md` — minuta (F14) em 2026-12-18 ⏸ **CHECKPOINT**
- `supabase/migrations/20261218_lgpd_retention_anonymization.sql` — funções de anonimização e expurgo

## Gaps abertos
Ver `.lgpd/gaps.md`.

## Próximo passo
Revisão humana/jurídica dos checkpoints **F12–F14** (`ROPA.md`, `RIPD`, `Política de Privacidade`) e execução de `20261218_lgpd_retention_anonymization.sql` no Supabase.
