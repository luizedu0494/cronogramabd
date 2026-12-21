# CronoLab — Sistema de Gestão de Cronogramas de Laboratórios

> **Plataforma web proprietária, intuitiva e moderna** desenvolvida para simplificar o agendamento de laboratórios acadêmicos em Universidades e Instituições de Ensino Superior (IES). Conecta alunos, professores, técnicos e coordenadores em um só ambiente organizado.

![Banner CronoLab](./imgbanner.png)

<p align="center">
  <a href="#sobre-o-projeto-e-origem">Sobre</a> •
  <a href="#fluxo-operacional-por-perfil">Perfis</a> •
  <a href="#mapa-do-site">Mapa do Site</a> •
  <a href="#demonstracao-visual-e-gifs">Demonstrações</a> •
  <a href="#recursos-e-evolucoes">Recursos</a> •
  <a href="#tecnologias-usadas">Tecnologias</a> •
  <a href="#seguranca-e-lgpd">Segurança & LGPD</a> •
  <a href="#executar-e-configurar-localmente">Executar Localmente</a>
</p>

<p align="center">
  <img alt="Deploy Vercel" src="https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white"/>
  <img alt="Database Supabase" src="https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white"/>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black"/>
  <img alt="MUI v7" src="https://img.shields.io/badge/UI-Material--UI%20v7-1E7EC8?style=for-the-badge&logo=mui&logoColor=white"/>
  <img alt="Status" src="https://img.shields.io/badge/Status-Ativo%20em%20Produ%C3%A7%C3%A3o-brightgreen?style=for-the-badge"/>
  <img alt="Licença" src="https://img.shields.io/badge/Licen%C3%A7a-Propriet%C3%A1ria%20%2F%20Comercial-red?style=for-the-badge"/>
</p>

<p align="center">
  <a href="https://cronogramabd.vercel.app"><strong>🌐 Acesse a Aplicação ao Vivo (Demonstração) →</strong></a>
</p>

---

## <a id="sobre-o-projeto-e-origem"></a>🔬 Sobre o Projeto & Origem

> [!NOTE]
> **VIVÊNCIA PRÁTICA NO AMBIENTE ACADÊMICO**  
> A ideia do **CronoLab** nasceu diretamente da rotina operacional. Atuando no dia a dia como **Auxiliar de Laboratório no Centro Universitário CESMAC e apoiando ativamente a coordenação**, vivenciei na prática os grandes desafios na gestão dos espaços físicos: trocas de mensagens dispersas, papéis perdidos e o retrabalho constante causado por choque de horários entre disciplinas.

Percebendo essa necessidade real, desenvolvi e apliquei o **CronoLab** diretamente no ambiente de trabalho: um sistema inteligente, transparente e robusto feito sob medida para facilitar o dia a dia dos **técnicos**, dar previsibilidade à **coordenação** e garantir acesso rápido para **professores e alunos**.

### ✅ Pilares Operacionais

- **Validação Automática contra Conflitos**: Bloqueio em tempo real de qualquer tentativa de agendamento duplicado para a mesma sala e horário, com exibição clara do motivo da ocupação.
- **Gestão Dinâmica de Laboratórios e Professores**: Cadastro, edição, reativação e desativação segura com análise de impacto e remanejamento em transação única — sem editar código nem fazer deploy.
- **Acessibilidade Multiplataforma**: Experiência detalhada no computador de bancada e compacta com *bottom sheet* no smartphone.
- **Comunicação Ativa & Notificações**: Alertas automáticos no navegador (Web Push VAPID), painel in-app (Realtime) e app mobile (Expo Push) via triggers e `pg_cron` no banco, com preferências por usuário, horário silencioso e resumo de alterações (*antes → depois*).
- **Integração de Relatórios**: Exportação direta para Excel, PDF e calendários corporativos (Google Agenda, Outlook, Apple Calendar).

---

## <a id="fluxo-operacional-por-perfil"></a>👥 Fluxo Operacional por Perfil

| Perfil | Atribuições no CronoLab |
| :--- | :--- |
| **Alunos e Visitantes** | Consulta pública da grade de aulas e disponibilidade em modo visitante seguro, sem necessidade de login (dados nominais de professores ocultos ao público). |
| **Professores e Técnicos** | Proposta de aulas práticas e revisões, seleção/sugestão de professor responsável, acompanhamento de designações e laboratórios favoritos. |
| **Coordenadores** | Aprovação/rejeição de propostas, gestão dinâmica de laboratórios (com análise de impacto) e professores (com aprovação de sugestões e mesclagem), avisos, períodos e relatórios. |

---

## <a id="mapa-do-site"></a>🗺️ Mapa do Site (Rotas e Navegação)

| Área | Rota | Acesso | Finalidade |
| :--- | :--- | :--- | :--- |
| **Painel Inicial** | `/`, `/dashboard` | Técnico, Coordenador | KPIs do dia/ano, agenda rápida e histórico recente (Adicionadas, Editadas, Exclusões) |
| **Calendário** | `/calendario` | Todos (incl. Visitante) | Visão semanal/diária, filtros dinâmicos por lab/curso/turno e Grade de Disponibilidade |
| **Disponibilidade** | `/consulta-disponibilidade` | Todos | Consulta direta de horários livres e ocupados por laboratório |
| **Agendamentos** | `/propor-aula`, `/propor-evento` | Técnico, Coordenador | Formulários de proposta/criação e edição (`/:aulaId`, `/:eventoId`) |
| **Área do Técnico** | `/minhas-propostas`, `/minhas-designacoes`, `/revisoes` | Técnico | Acompanhamento de propostas enviadas, escalas designadas e revisões |
| **Comunicação & Apoio** | `/avisos`, `/download-cronograma`, `/ajuda`, `/perfil` | Autenticados (`avisos`/`download`/`ajuda` públicos) | Mural de avisos, exportação PDF/Excel/iCal, FAQ e preferências/perfil |
| **Gestão › Aprovações** | `/gerenciar-aprovacoes` | Coordenador | Aprovar ou rejeitar propostas pendentes com resolução de conflitos |
| **Painéis de TV (Kiosk)** | `/painel`, `/painel/lab/:labId` | Público (TVs/Totens) | Painel geral do corredor (rodízio 15s + avisos) e painel da porta do laboratório com QR Code |
| **Gestão › Cadastros & Operação** | `/gerenciar-laboratorios`, `/gerenciar/qr-laboratorios`, `/gerenciar-professores`, `/gerenciar-usuarios`, `/gerenciar-eventos-avancado`, `/gerenciar-periodos`, `/gerenciar-avisos` | Coordenador | Gestão dinâmica de laboratórios, impressão de QR Codes em A4, professores, usuários, eventos, períodos bloqueados e avisos |
| **Gestão › Análises & Sistema** | `/analise-aulas`, `/analise-eventos`, `/importar-cronograma-externo`, `/verificar-integridade`, `/backup-sistema` | Coordenador | Análises estatísticas, importação inteligente (Excel/Word/IA), integridade e backup |

---

## <a id="demonstracao-visual-e-gifs"></a>🖥️ Demonstração Visual & GIFs

### 💻 Navegador Desktop (Computador)

#### 1. Modo Visitante (Acesso Público e Consulta de Aulas)
![Modo Visitante Desktop](./src/assets/gifs/visitante.gif)

#### 2. Tela Inicial do Técnico
![Inicial do Técnico](./src/assets/gifs/inicial%20do%20tecnico.gif)

#### 3. Propor e Agendar Aulas Práticas
![Propor Aulas Técnico](./src/assets/gifs/propor%20aulas%20tecnico.gif)
![Agendamento de Aula](./src/assets/gifs/agendamento%20de%20aula.gif)

#### 4. Calendário do Próprio Técnico
![Calendário Próprio do Técnico](./src/assets/gifs/calendario%20proprio%20tecnico.gif)

#### 5. Dashboard do Técnico
![Dashboard do Técnico](./src/assets/gifs/dashboard%20tecnico.gif)

#### 6. Dashboard e Calendário do Coordenador
![Dashboard do Coordenador](./src/assets/gifs/dashboard%20coordenador.gif)
![Calendário do Coordenador](./src/assets/gifs/calendario%20coordenador.gif)

#### 7. Central e Gerenciador de Propostas
![Gerenciador de Propostas](./src/assets/gifs/gerenciador%20de%20propostas.gif)

#### 8. Cadastro de Feriados e Manutenções Preventivas
![Bloqueio de Feriados e Manutenção](./src/assets/gifs/feriados.gif)

#### 9. Relatórios & Download do Cronograma
![Download de Relatórios](./src/assets/gifs/download%20relatorios.gif)

#### 10. Central de Ajuda & FAQ
![FAQ e Central de Ajuda](./src/assets/gifs/faq.gif)

#### 11. Cadastro de Usuários & Configurações de Perfil
![Cadastro de Usuários](./src/assets/gifs/cadastro.gif)
![Configurações de Perfil](./src/assets/gifs/perfil.gif)

---

### 📱 Navegador Mobile (Smartphone)

#### 1. Modo Visitante no Celular
![Modo Visitante no Celular](./src/assets/gifs/visitante-cel.gif)

#### 2. Painel de Coordenadores e Técnicos no Celular
![Coordenador e Técnico no Celular](./src/assets/gifs/coordenadoretecnico-cel.gif)

---

## <a id="recursos-e-evolucoes"></a>✨ Recursos e Evoluções

- **Laboratórios Dinâmicos (`tipos_laboratorio` + `laboratorios`)**: Criação, edição (com atualização histórica em cascata), reativação e desativação segura com **análise de impacto e remanejamento em transação única**.
- **Cadastro de Professores (`professores`)**: Referência dedicada para os técnicos, com suporte a sugestões feitas por técnicos, aprovação pela coordenação, mesclagem de duplicados e ocultação automática para visitantes públicos.
- **Ocupação Visível em Tempo Real (`laboratorio_ocupado`)**: Os seletores exibem apenas laboratórios ativos e mostram o motivo exato de ocupação (aula aprovada, proposta pendente, manutenção ou período bloqueado).
- **Calendário Responsivo (PC Detalhado × Mobile Compacto)**: Cards de aulas e eventos exibem chips de laboratório/curso e detalhes no desktop, e visão compacta com sigla + *bottom sheet* no celular.
- **Notificações Ampliadas & Lembretes**: Triggers no banco (`trg_notificar_aulas`, `trg_notificar_eventos`) com registro de *antes → depois*, chave anti-duplicidade (`dedupe_key`), `tag` única anti-sobreposição no Web Push, deduplicação no desktop, limpeza automática de tokens inválidos (`404`/`410`/`DeviceNotRegistered`), lembretes automáticos ~1h antes das aulas via `pg_cron` e tela de preferências no Perfil (`receber_in_app`, `receber_push`, categorias e horário silencioso).
- **CI Automatizado (GitHub Actions)**: Workflow em [.github/workflows/ci.yml](./.github/workflows/ci.yml) executando `npx vitest run` e `npm run build` em Node 22 a cada `push` ou `pull_request` para `main`.
- **Command Palette (`Ctrl + K` / `Cmd + K`)** e **Assistente IA** integrado aos laboratórios e professores ativos do banco.
- **Importação & Exportação**: Planilhas Excel (`.xlsx`), Word (`.docx`), PDF, Excel e assinatura de calendário iCal (`.ics` / `webcal://` via Edge Function `calendario-ics` com dobra UTF-8 RFC 5545 e filtro `?curso=`, `?lab=`, `?turno=`).
- **Modo Kiosk & QR Codes em Lote**: Painel da porta (`/painel/lab/:labId`) e painel geral do corredor (`/painel`) com rodízio de 15s, barra de avisos prioritários, Realtime filtrado, Wake Lock, tela cheia sincronizada e recarga diária às 05:00; página `/gerenciar/qr-laboratorios` para impressão em A4.
- **Qualidade de Vida no Calendário & Aprovações**: Visões salvas em `localStorage`, legenda recolhível, link direto para aula (`?date=&aula=`), desfazer exclusão via lixeira segura no banco (`aulas_lixeira` / `restaurar_aula_da_lixeira`), atalhos de teclado (`J`/`K`/`A`/`R`/`?` em Aprovações com rolagem automática) e compartilhamento via WhatsApp.
- **PWA & Acessibilidade**: Atalhos no ícone do app (`manifest.json`), selo numérico de pendências (`setAppBadge`), aviso de nova versão do Service Worker (`SKIP_WAITING`), skip-link *"Pular para o conteúdo"* (`<main>`), lista branca de cache offline e opção no Perfil para desativar atalhos de 1 tecla.

---

## <a id="tecnologias-usadas"></a>🛠️ Tecnologias Usadas

- **Frontend**: [React 19](https://react.dev/), [Vite 7](https://vitejs.dev/), [Material-UI (MUI v7)](https://mui.com/), [TanStack Query](https://tanstack.com/query/), [Zustand](https://zustand-demo.pmnd.rs/), [Sonner](https://sonner.emilkowal.ski/), [Dayjs](https://day.js.org/)
- **Backend & Banco de Dados**: [Supabase](https://supabase.com/) (PostgreSQL + Auth PKCE + RPCs/Triggers + Realtime + Edge Functions + RLS)
- **IA & Análise Preditiva**: Groq API (Proxy Serverless autenticado em `/api/groq`), Brain.js
- **Hospedagem & Serverless**: [Vercel](https://vercel.com/) (Vercel Functions + Rewrites SPA)
- **Testes & Qualidade**: [Vitest](https://vitest.dev/), Testing Library, GitHub Actions (CI)
- **Documentos & Dados**: ExcelJS, PapaParse, jsPDF, Mammoth, Tesseract.js (OCR)

---

## <a id="seguranca-e-lgpd"></a>🔒 Segurança & Privacidade (LGPD)

O projeto conta com controles técnicos de segurança e artefatos de governança alinhados à **LGPD (Lei nº 13.709/2018)** e às resoluções da ANPD:

- **Autenticação & Controle de Acesso (RLS)**: Sessão real via Supabase Auth (sem fallback local em `localStorage`) e políticas de menor privilégio com suporte a `current_user_uid()`, lixeira segura (`aulas_lixeira` e `restaurar_aula_da_lixeira`) e proteção de dados nominais para visitantes em [20261218100000_remediacao_seguranca_e_logica.sql](./supabase/migrations/20261218100000_remediacao_seguranca_e_logica.sql), [20261218110000_privacidade_anon_e_lote.sql](./supabase/migrations/20261218110000_privacidade_anon_e_lote.sql), [20261218120000_notificacoes_preferencias_desacopladas.sql](./supabase/migrations/20261218120000_notificacoes_preferencias_desacopladas.sql) e [20261218180000_seguranca_lixeira_e_preparo.sql](./supabase/migrations/20261218180000_seguranca_lixeira_e_preparo.sql).
- **Proteção de Endpoints Serverless (`/api/*` e Edge Functions)**:
  - Proxy de IA ([api/groq.js](./api/groq.js)) exige sessão autenticada do Supabase (`Bearer` token), CORS restrito por origem (`ALLOWED_ORIGIN`) e chave `GROQ_API_KEY` isolada apenas no servidor (sem prefixo `VITE_`).
  - Webhooks ([api/telegram-webhook.js](./api/telegram-webhook.js), [api/send-notification.js](./api/send-notification.js) e [despachar-notificacao](./supabase/functions/despachar-notificacao/index.ts)) utilizam segredos obrigatórios com comparação em tempo constante e escape HTML.
- **Retenção, Expurgo e Anonimização (DSAR)**: Funções `anonimizar_usuario_lgpd(target_uid)` e `expurgar_dados_expirados_lgpd()` em [20261218_lgpd_retention_anonymization.sql](./supabase/migrations/20261218_lgpd_retention_anonymization.sql).
- **Documentação de Governança (`.lgpd/`)**: [STATUS.md](./.lgpd/STATUS.md), [data-map.md](./.lgpd/data-map.md), [legal-basis.md](./.lgpd/legal-basis.md), [gaps.md](./.lgpd/gaps.md), [ROPA.md](./.lgpd/ROPA.md), [ripd-cronolab.md](./.lgpd/RIPD/ripd-cronolab.md), [privacy-policy-v1.md](./.lgpd/policies/privacy-policy-v1.md), [encarregado.md](./.lgpd/encarregado.md), [vendors.md](./.lgpd/vendors/vendors.md), [transfers.md](./.lgpd/transfers/transfers.md), [retention.md](./.lgpd/retention.md), [dsar-workflow.md](./.lgpd/dsar/dsar-workflow.md) e [runbook.md](./.lgpd/incidents/runbook.md).

---

## <a id="executar-e-configurar-localmente"></a>⚙️ Executar e Configurar Localmente

### 1. Clonar o Repositório
```bash
git clone https://github.com/luizedu0494/cronogramabd.git
cd cronogramabd
```

### 2. Instalar as Dependências
```bash
npm install
```

### 3. Configurar as Variáveis de Ambiente
Crie um arquivo `.env` na raiz do projeto com as credenciais do Supabase (veja mais opções em [.env.example](./.env.example)):

```env
VITE_SUPABASE_URL=https://seu_projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua_chave_publica_supabase
```

### 4. Iniciar o Servidor de Desenvolvimento
```bash
npm run dev
```
Acesse `http://localhost:5173`.

### 5. Executar Testes e Build de Produção
```bash
npx vitest run
npm run build
```

---

## <a id="licenca-e-direitos-comerciais"></a>📄 Licença e Direitos Comerciais

> [!IMPORTANT]
> **PRODUTO COMERCIAL PROPRIETÁRIO**  
> Este software é um produto **Proprietário e Comercial**. Todos os direitos reservados ao desenvolvedor.  
> Proibida a reprodução, cópia, distribuição ou comercialização não autorizada do código-fonte ou de suas partes. Para licenciamento corporativo ou aquisição de direitos de uso para instituições de ensino, entre em contato.
