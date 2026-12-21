# Resumo Técnico do Projeto — CronoLab (`cronogramabd`)

> Documento de contexto atualizado até o commit `135f0f0` (21/12/2026) para onboarding rápido de outra IA ou desenvolvedor.

---

## 1. Visão Geral e Stack

O **CronoLab** é um sistema web/PWA (com suporte a empacotamento Android via Capacitor) para agendamento, aprovação, análise e exibição em TVs/corredores dos laboratórios acadêmicos do CESMAC.

- **Frontend:** React 19 + Vite 7 + Material UI (`@mui/material` v7) + `lucide-react` + `sonner` (toasts) + `chart.js` / `react-chartjs-2` + `dayjs` (`pt-br`).
- **Estado & Dados:** `@tanstack/react-query` (com persistência offline) + Supabase (`@supabase/supabase-js` v2) com Postgres, Auth, Realtime e RPCs/Triggers.
- **Backend Serverless (Vercel):** `api/groq.js` (assistente/extração com Groq) e `api/telegram-webhook.js`.
- **Testes:** Vitest (`npx vitest run`).
- **Deploy:** Vercel (`main` → `https://cronogramabd.vercel.app`).

---

## 2. Perfis de Acesso (`userInfo.role`)

- **`visualizador` / visitante:** consulta calendário, disponibilidade e compartilha no WhatsApp (sem expor nomes de professores para visitantes).
- **`tecnico`:** visualiza cronograma, designações, calendário de revisões técnico e reporta/acompanha preparo.
- **`coordenador`:** acesso completo — aprova/rejeita propostas, gerencia aulas, eventos, laboratórios, professores, usuários, avisos, lixeira, análises e painéis de TV/QR.

---

## 3. Principais Módulos e Funcionalidades Implementadas

### 3.1. Agendamento, Calendário e Marcação Rápida
- **Calendário Principal** (`src/pages/Cronograma/CalendarioCronograma.jsx`):
  - Visualização semanal/mensal com filtros por curso, laboratório, tipo de laboratório e busca.
  - **Marcação Rápida (Ocupação do Dia):** drawer lateral exibindo apenas os horários realmente livres por laboratório no dia (bloqueando horários já ocupados no `QuickBookDialog.jsx`, mesmo quando há filtro de laboratórios ativo na tela).
  - **Hover Card / Detalhes:** resumo rico ao passar o mouse, duplicação rápida de aula, exportação `.ics` (UTF-8, alarme, feriados e metadados), compartilhamento individual ou em lote no WhatsApp.
  - **Exclusão com "Desfazer" + Lixeira:** exclusão individual (aula ou evento) e em lote com `toast` de "Desfazer" e suporte a restauração pela Lixeira (`GerenciarLixeira.jsx`, RPC `listar_lixeira_aulas` e `restaurar_aula`).
  - **Propor Aula / Evento** (`src/ProporAulaForm.jsx`, `src/ProporEventoForm.jsx`): fluxo completo com templates salvos, seleção de múltiplos cursos/laboratórios, materiais necessários, detecção preventiva de conflitos e suporte a aulas/eventos em lote.

### 3.2. Agrupamento Multi-Laboratório (`grupo_id`)
- Aulas e eventos que ocorrem simultaneamente em vários laboratórios (ex.: `Anatomia 1`, `Anatomia 2`, `Microscopia 1` ou eventos de `Giro`) geram uma linha por laboratório no banco, mas compartilham o mesmo **`grupo_id`** (`uuid`):
  - Migrations: `20261221060000_aula_grupo_id.sql`, `20261221070000_eventos_grupo_id.sql` e `20261221080000_backfill_grupo_id_antigos.sql`.
  - Helper central: `src/utils/agruparAulasGrupo.js` (`agruparAulasPorGrupo`, `contarAulasUnicas`, `agruparLogsPorGrupo`).
  - **Onde agrupa:**
    - `CalendarioCronograma.jsx`, `AulaCard.jsx` e `EventoCard.jsx` (exibem 1 card com vários `<Chip>` de laboratório).
    - `GerenciarAprovacoes.jsx` (aprova/rejeita todo o grupo de uma vez).
    - `PaginaInicial.jsx` (KPIs `Aulas Hoje`, `Revisões Hoje`, `Aulas 2026`, `Revisões 2026`, `Provas 2026`, `Eventos 2026`, além de `Eventos Adicionados` e `Eventos Excluídos`).
    - Cards recentes (`UltimasAulasCard.jsx`, `UltimasEdicoesCard.jsx`, `UltimasExclusoesCard.jsx`).
    - `AnaliseAulas.jsx` e `AnaliseEventos.jsx` (gráficos gerais contam por evento/aula única via `grupo_id`; gráficos por laboratório contam o uso de cada sala individualmente).

### 3.3. Laboratórios Dinâmicos e Professores no Banco
- Laboratórios e tipos saíram da lista estática para o Supabase (`laboratorios` e `tipos_laboratorio`), consumidos pelo hook `src/hooks/useLaboratorios.ts` (que retorna `{ todos, ativos, tipos, porNome, porId, porSlug, porTipo }`).
- Gerenciamento em `GerenciarLaboratorios.jsx` (com desativação segura / `ativo_ate` / `sigla`) e `GerenciarProfessores.jsx` (com unificação de cadastros duplicados).

### 3.4. Painéis de TV, Corredor e Central de QR Codes (Kiosk)
- **`PainelPortaLab.jsx` (`/painel`):** modo TV isolado (sem AppBar padrão), alternância automática entre laboratórios, suporte a filtro por setor/tipo (`?tipo=...`), heartbeat de TVs online, recarga remota, canal fixo de corredor/avisos e QR Code no rodapé para consulta no celular.
- **`ImprimirQRLaboratorios.jsx`:** Central de QR Codes e links prontos para TVs/tablets, com filtro por setor/tipo e impressão em folhas A4 (incluindo folha de entrada do setor).
- **`StatusSistema.jsx` (`/status`):** página de saúde/status do sistema e TVs conectadas.

### 3.5. Notificações, Lembretes, Reportes e Segurança/LGPD
- **Notificações & Push:** preferências desacopladas por usuário, lembretes automáticos via `pg_cron` (véspera às 17h e dia às 07h), notificação de janela de 60s / desfazer aprovação e restauração da lixeira.
- **Reportes de Erro em Aulas:** fluxo para técnicos/usuários reportarem problemas em aulas (`20261221050000_sprint19_reportes_aula.sql`).
- **Segurança & LGPD:** políticas RLS endurecidas (`20261218010000_harden_rls_policies.sql`), privacidade para visitantes (`anon`), retenção/anonimização LGPD (`.lgpd/` e `20261218020000_lgpd_retention_anonymization.sql`), `REVOKE` na lixeira (`20261221010000_lixeira_revoke_e_listar.sql`).

### 3.6. Análises e Previsão de Demanda
- **`AnaliseAulas.jsx`:** busca aulas com `aula_cursos(curso)`, gráficos de Proposta vs. Aprovação, Volume por Curso/Combinação, Uso por Laboratório, Tipos de Atividade, Turno, Dia da Semana, Mês e seção dedicada de Provas.
- **`AnaliseEventos.jsx`:** gráficos por Tipo, Laboratório e Volume Mensal.
- **`HeatmapOcupacao.jsx` + `predictionService.js`:** matriz Lab × Bloco de Horário e cards de *Previsão de Demanda & Risco de Conflitos* ordenados por uso.

### 3.7. Melhorias Recentes de UX e Qualidade de Vida (Última entrega)
- **Atalhos globais e locais:**
  - `Ctrl+K` / `Cmd+K`: abre o `CommandPalette.jsx`.
  - `/`: foca automaticamente o campo de busca/filtro visível da página atual (ou abre a paleta de comandos se não houver busca local).
  - `autoFocus` no primeiro campo dos formulários/modais principais (`ProporAulaForm`, `ProporEventoForm`, `GerenciarProfessores`, `GerenciarLaboratorios`, `GerenciarEventosAvancado`).
- **Hierarquia visual por status:** `border-left` colorido por status/tipo em `GerenciarAprovacoes.jsx`, `MinhasPropostas.jsx`, `HistoricoAulas.jsx` e `GerenciarEventosAvancado.jsx`.
- **Ações rápidas inline + UI otimista com "Desfazer":** em `GerenciarEventosAvancado.jsx` (botões Editar/Excluir no hover + toast com 5s para desfazer exclusão) e em `GerenciarAprovacoes.jsx` (aprovar/rejeitar em 1 clique com UI otimista).
- **Persistência de filtros:** hook `src/hooks/useFiltroPersistido.js` (`sessionStorage`) mantendo filtros ativos ao navegar entre telas (`AnaliseAulas`, `AnaliseEventos`, `GerenciarAprovacoes`, `HistoricoAulas`, `ListagemMensalAulas`).
- **Estados vazios acionáveis:** `src/components/EmptyState.tsx` conectado com botão de ação (*"Limpar filtros"*, *"Limpar busca"*, *"+ Propor Aula"*, *"+ Novo Evento"*).
- **Limpeza de código:** remoção de 8 arquivos mortos sem referências no projeto.

---

## 4. Comandos Úteis para Desenvolvimento

- `npm run dev` — inicia o servidor local Vite.
- `npx vitest run` — executa a suíte de testes unitários/componentes.
- `npm run build` — gera o build de produção em `dist/`.
