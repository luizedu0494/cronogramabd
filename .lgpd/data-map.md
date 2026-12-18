# Mapeamento de Dados Pessoais (`data-map.md`) — CronoLab

> **Etapa:** L2 (`lgpd-data-mapping`) | **Data:** 2026-12-18 | **Regime:** Controlador Padrão (IES)

## 1. Atividades de Tratamento por Funcionalidade

| ID | Atividade / Feature | Dados Pessoais Tratados | Categoria | Titulares | Origem / Coleta | Armazenamento | Compartilhamento / Operadores |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AT-01** | **Cadastro, Autenticação e Controle de Acesso** | `uid`, `name`, `email`, `role`, `status`, `photo_url` | Comum | Professores, técnicos, coordenadores | Formulário de cadastro / Auth | Supabase (`public.users`, Supabase Auth) / legado Firebase | Supabase, Vercel (e legado Firebase/Cloudinary para `photo_url`) |
| **AT-02** | **Agendamento e Gestão de Cronograma de Aulas** | `proposto_por_uid`, `proposto_por_nome`, `tecnicos[]`, `observacoes` | Comum | Professores, técnicos | Formulário de agendamento / importação | Supabase (`public.aulas`) | Supabase, Vercel *(leitura pública de grade no modo visitante)* |
| **AT-03** | **Manutenções, Feriados e Avisos Institucionais** | `criado_por_uid`, `criado_por_nome`, `autor`, `criado_por` | Comum | Coordenadores | Painel do coordenador | Supabase (`eventos_manutencao`, `avisos`) | Supabase, Vercel *(leitura pública no modo visitante)* |
| **AT-04** | **Notificações por E-mail (Designação)** | `email`, `name`, nome/e-mail do proponente, detalhes da aula | Comum | Técnicos, professores | Disparo via `api/send-notification.js` | Brevo (logs de envio) / Firestore legado | Vercel, Brevo, Firebase (legado) |
| **AT-05** | **Notificações Push (Web VAPID & Mobile Expo)** | `user_uid`, `endpoint`, `p256dh`/`auth`, `user_agent`, `expo_token`, `platform`, `device_name` | Comum (identificadores de dispositivo) | Usuários autenticados | Opt-in do navegador / app Capacitor | Supabase (`push_subscriptions`, `push_tokens_mobile`, `notificacoes`) | Supabase, Expo Push Service, Push Services (Google/Apple/Mozilla) |
| **AT-06** | **Notificações via Telegram** | `telegram_chat_id`, `user_uid`, `codigo`, conteúdo da mensagem | Comum | Técnicos, coordenadores | Vinculação voluntária + webhook | Supabase (`users`, `telegram_vinculos_pendentes`) | Supabase, Vercel, Telegram Bot API |
| **AT-07** | **Assistente de IA e Importação de Cronogramas** | Prompts do usuário e textos de cronogramas (podem conter nomes de docentes/técnicos) | Comum | Usuários autenticados | `AssistenteIATecnico`, `AnaliseEstatisticas`, `ImportarAgendamento` | Processamento em trânsito via `/api/groq` | Vercel, Groq API |
| **AT-08** | **Auditoria e Logs Operacionais** | `type`, `payload` (JSONB com dados de ações), IP em headers HTTP na Vercel | Comum | Usuários autenticados / visitantes (IP) | Ações do sistema | Supabase (`public.logs`) / logs Vercel | Supabase, Vercel |

## 2. Triagem de Dados Sensíveis e Menores
- **Dados pessoais sensíveis (Art. 5º, II LGPD):** Não identificados no schema atual (`users`, `aulas`, `notificacoes`). *Atenção:* campos de texto livre (`observacoes` em `aulas`, prompts em `/api/groq`) devem ser orientados a não receber dados de saúde/sensíveis.
- **Menores de 18 anos / ECA Digital (Lei nº 15.211/2025):** Não aplicável (login restrito a equipe acadêmica/técnica; acesso discente sem cadastro/autenticação).
