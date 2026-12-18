# Bases Legais por Atividade (`legal-basis.md`) — CronoLab

> **Etapa:** L3 (`lgpd-legal-basis`) | **Data:** 2026-12-18 | **Referência:** Art. 7º da Lei nº 13.709/2018 (LGPD)
> *Nota: As bases legais abaixo são hipóteses técnicas iniciais e requerem validação jurídica formal pela IES.*

| ID | Atividade | Base Legal Sugerida (LGPD) | Justificativa Técnica | Requisitos Associados |
| :--- | :--- | :--- | :--- | :--- |
| **AT-01** | Cadastro, Autenticação e Controle de Acesso | **Execução de contrato ou procedimentos preliminares** (Art. 7º, V) / **Legítimo interesse** (Art. 7º, IX) | Vínculo funcional/acadêmico de professores, técnicos e coordenadores para operar o agendamento institucional | Transparência (Art. 9º); revisão de aprovações pendentes |
| **AT-02** | Agendamento e Gestão de Cronograma | **Execução de contrato** (Art. 7º, V) | Atividade-fim operacional do ambiente de trabalho nos laboratórios da IES | Minimização de dados pessoais na grade pública (modo visitante) |
| **AT-03** | Manutenções, Feriados e Avisos | **Execução de contrato** (Art. 7º, V) / **Legítimo interesse** (Art. 7º, IX) | Comunicação operacional sobre disponibilidade de laboratórios | Evitar exposição desnecessária de dados pessoais em avisos públicos |
| **AT-04** | Notificações por E-mail (Designação) | **Execução de contrato** (Art. 7º, V) | Necessário para cientificar o técnico designado para a aula prática | Escape HTML (já aplicado) e retenção limitada |
| **AT-05** | Notificações Push (Web/Mobile) | **Consentimento** (Art. 7º, I) | Opt-in explícito no navegador/dispositivo para receber alertas push | Permitir revogação/desativação (`ativo = false` ou remoção do token) a qualquer momento |
| **AT-06** | Notificações via Telegram | **Consentimento** (Art. 7º, I) | Vinculação voluntária da conta via código (`telegram_vinculos_pendentes`) | Permitir desvincular (`telegram_chat_id = null`) facilmente no perfil |
| **AT-07** | Assistente de IA e Importação (`api/groq.js`) | **Legítimo interesse** (Art. 7º, IX) ou **Execução de contrato** (Art. 7º, V) | Produtividade na consulta e extração de cronogramas | Elaborar LIA (Art. 10), informar usuário e minimizar nomes antes do envio à Groq |
| **AT-08** | Auditoria e Logs Operacionais | **Legítimo interesse** (Art. 7º, IX — segurança e integridade) / **Cumprimento de obrigação legal** (Art. 7º, II — Marco Civil, quando aplicável) | Rastreabilidade de alterações e prevenção a abusos/rate-limit | Definir prazo de retenção/expurgo (ex.: 6 meses a 1 ano) e evitar dados excessivos em `payload` |

## LIA — Avaliação de Legítimo Interesse (Resumo Inicial — Art. 10 LGPD)
- **Atividades cobertas:** AT-07 (IA Groq) e AT-08 (Logs de auditoria).
- **Finalidade legítima:** Segurança operacional, prevenção a conflitos de agenda e apoio à gestão acadêmica.
- **Necessidade / Minimização:** Restringir logs ao mínimo necessário e evitar envio de dados pessoais identificáveis nos prompts à Groq sempre que possível.
- **Salvaguardas:** Autenticação obrigatória em `/api/groq`, RLS restrita a coordenadores em `public.logs`, transparência na Política de Privacidade e possibilidade de oposição pelo titular.
