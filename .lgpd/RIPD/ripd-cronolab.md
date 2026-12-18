# RIPD — Relatório de Impacto à Proteção de Dados Pessoais (Art. 38 LGPD)

> **Projeto:** CronoLab (`cronogramabd`) | **Data:** 2026-12-18 | **Status:** Minuta preventiva (`⏸ CHECKPOINT` — requer revisão do Encarregado / Jurídico)

## 1. Descrição Sistemática do Tratamento
O **CronoLab** gerencia o agendamento de laboratórios acadêmicos em ambiente universitário (IES). Alunos e visitantes consultam a grade pública sem login; professores, técnicos e coordenadores autenticam-se para propor, aprovar, designar e acompanhar aulas práticas, manutenções e avisos, utilizando notificações (in-app, e-mail, Web/Mobile Push, Telegram) e assistente de IA.

## 2. Necessidade e Proporcionalidade
- **Minimização:** Apenas dados funcionais necessários (`uid`, `name`, `email`, `role`, vínculo de dispositivos quando autorizado) são coletados. Alunos não são cadastrados.
- **Bases legais:** Predominantemente execução de contrato/vínculo institucional (Art. 7º, V), consentimento para canais opcionais de push/Telegram (Art. 7º, I) e legítimo interesse com salvaguardas para logs e IA (Art. 7º, IX e Art. 10).

## 3. Avaliação de Riscos e Medidas Mitigadoras
| Risco Identificado | Probabilidade / Impacto | Medidas Técnicas Aplicadas / Planejadas | Risco Residual |
| :--- | :--- | :--- | :--- |
| Acesso indevido ao banco via `anon key` | Alta → **Mitigado** | RLS de menor privilégio aplicada (`20261218_harden_rls_policies.sql`) | Baixo |
| Exposição de segredos ou abuso de endpoints (`/api/groq`, webhooks) | Alta → **Mitigado** | Remoção de `VITE_GROQ_API_KEY` do frontend; auth JWT em `/api/groq`; segredos obrigatórios em webhooks | Baixo (após rotação de chaves na Vercel) |
| Envio involuntário de PII para IA externa (Groq) | Média / Médio | Aviso ao usuário, minimização de nomes nos prompts e validação de DPA/zero-retention com Groq | Médio (depende de DPA) |
| Retenção indefinida de histórico nominal e logs | Média / Médio | Funções `anonimizar_usuario_lgpd()` e `expurgar_dados_expirados_lgpd()` (`20261218_lgpd_retention_anonymization.sql`) | Baixo (após agendamento/execução no Supabase) |
| Transferência internacional sem documentação | Média / Alto | Mapeamento em `transfers.md`; pendente validação jurídica de DPAs/SCCs (Res. 19/2024) | Médio (pendência documental) |

## 4. Parecer Técnico Preliminar
Com as correções de RLS, blindagem de APIs e funções de anonimização/expurgo implementadas, os principais riscos técnicos de confidencialidade e integridade encontram-se mitigados. Permanecem como pendências prioritárias de governança: formalização do Encarregado (DPO), assinatura/arquivamento de DPAs com SCCs e publicação da Política de Privacidade.
