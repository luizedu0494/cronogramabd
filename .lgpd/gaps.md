# Gap Analysis Priorizado LGPD — CronoLab (`cronogramabd`)

> **Legenda normativa:**
> - **[LEI]** = Exigência legal/regulatória expressa (LGPD — Lei nº 13.709/2018 ou Resoluções da ANPD)
> - **[BOAS PRÁTICAS]** = Controle técnico/organizacional recomendado para segurança e conformidade (Art. 46 / Art. 50 LGPD)

---

## P0 — Críticos (Ação imediata)

1. **[LEI] Ausência de Política de Privacidade / Aviso de Transparência (Art. 9º LGPD)**
   - Não há política de privacidade versionada ou link visível no login/cadastro informando finalidade, base legal, compartilhamento com terceiros (Groq, Brevo, Supabase, Vercel, Telegram, Firebase) e direitos do titular.
2. **[LEI] Ausência de Encarregado (DPO) designado e canal público (Art. 41 LGPD + Res. CD/ANPD nº 18/2024)**
   - Como o controlador está em **Regime Padrão** (sem dispensa ATPP), a designação formal do Encarregado e a divulgação clara de identidade e contato são obrigatórias.
3. **[LEI] Ausência de fluxo para Direitos dos Titulares — DSAR (Art. 18 LGPD)**
   - Não há endpoint ou processo documentado para atendimento de confirmação de tratamento, acesso, correção, eliminação ou revogação de consentimento (prazo legal: 15 dias para declaração completa — Art. 19, II).

## P1 — Altos (Curto prazo)

4. **[LEI] Ausência de ROPA — Registro das Operações de Tratamento (Art. 37 LGPD)**
   - Necessário consolidar as atividades de tratamento (gestão de usuários, cronograma, notificações, IA/Groq, logs) com suas respectivas bases legais (Art. 7º).
5. **[LEI] Transferência Internacional de Dados sem documentação de mecanismo (Art. 33 LGPD + Res. CD/ANPD nº 19/2024 e nº 32/2026)**
   - O sistema envia dados pessoais ou conteúdos de usuários para provedores fora do Brasil (Groq, Brevo, Vercel, Firebase, Cloudinary, Expo, Telegram, e possivelmente Supabase). Falta inventário de países, verificação de adequação/SCCs e DPAs assinados.
6. **[LEI] Envio de textos para IA externa (`api/groq.js`) sem aviso de privacidade e minimização (Art. 6º, III e Art. 9º LGPD)**
   - Cronogramas importados ou prompts no assistente podem conter nomes de professores/técnicos enviados à API da Groq. Recomenda-se aviso explícito e higienização/minimização antes do envio.
7. **[BOAS PRÁTICAS] Retenção indefinida e ausência de anonimização pós-exclusão (`aulas`, `logs`, `notificacoes`, `telegram_vinculos_pendentes`)**
   - `aulas.proposto_por_nome`, `aulas.tecnicos[]` e `eventos_manutencao.criado_por_nome` mantêm nomes em texto mesmo após exclusão do usuário (`ON DELETE SET NULL`). `logs.payload` e `notificacoes` não têm política de expurgo/TTL.

## P2 — Médios (Médio prazo / Governança)

8. **[BOAS PRÁTICAS] Runbook de Resposta a Incidentes e Registro de 5 anos (Art. 48 LGPD + Res. CD/ANPD nº 15/2024)**
   - Falta runbook operacional e registro interno de incidentes (prazo de comunicação à ANPD e titulares: 3 dias úteis em caso de risco/dano relevante — Art. 6º Res. 15/2024).
9. **[BOAS PRÁTICAS] Avaliação de necessidade de RIPD — Relatório de Impacto (Art. 38 LGPD)**
   - Recomendável elaborar RIPD preventivo cobrindo autenticação, logs de auditoria e uso de IA (Groq).
10. **[BOAS PRÁTICAS] Migração/limpeza de legado Firebase vs Supabase**
    - Coexistência de código legado Firebase (`api/auth-validate.js`, `api/save-push-token.js`, `api/send-notification.js`) e Supabase aumenta a superfície de dados replicados em dois provedores.
