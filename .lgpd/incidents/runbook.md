# Runbook de Resposta a Incidentes de Segurança (`runbook.md`)

> **Etapa:** F11 (`lgpd-incident-response`) | **Data:** 2026-12-18
> **Base normativa:** Art. 48 da LGPD + **Resolução CD/ANPD nº 15/2024**

## 1. Linha do Tempo Obrigatória (Regime Padrão)
- **T+0 (Ciência):** Registrar data/hora exata da ciência em [log.md](file:///c:/Users/Luiz/Documents/cronograma/.lgpd/incidents/log.md).
- **Contenção imediata:** Revogar chaves comprometidas (Vercel/Supabase/Groq/Brevo/Telegram), bloquear sessões/tokens afetados e preservar logs antes de alterar estado.
- **Triagem de risco relevante (Art. 5º Res. 15/2024):** Avaliar se o incidente envolve risco ou dano relevante aos titulares (critérios: escala, dados sensíveis, credenciais, menores, impacto financeiro/moral).
- **Prazo de Comunicação (Art. 6º Res. 15/2024):** **Até 3 dias úteis** da ciência para comunicar à **ANPD** e aos **titulares afetados** (quando aplicável).
- **Guarda obrigatória (Art. 10 Res. 15/2024):** Manter registro interno de todo incidente (mesmo os não comunicáveis à ANPD) por **no mínimo 5 anos**.
