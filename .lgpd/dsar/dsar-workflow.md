# Fluxo de Atendimento aos Direitos dos Titulares — DSAR (`dsar-workflow.md`)

> **Etapa:** F10 (`lgpd-dsar`) | **Data:** 2026-12-18 | **Base:** Art. 18 e Art. 19 da LGPD (Regime Padrão)

## 1. Prazos Legais (Regime Padrão — sem ATPP)
- **Confirmação de existência de tratamento** em formato simplificado: imediata (Art. 19, I).
- **Declaração clara e completa** (origem, critérios, finalidade): **até 15 dias** da solicitação (Art. 19, II).

## 2. Mapeamento dos Direitos no CronoLab
| Direito (Art. 18 LGPD) | Como atender no CronoLab |
| :--- | :--- |
| **Confirmação e Acesso (I, II)** | Exportação dos dados do usuário em `users`, `aulas` propostas, `notificacoes` e vínculos Push/Telegram via perfil ou canal do Encarregado. |
| **Correção (III)** | Edição de `name` / `photo_url` no perfil; alteração de `role` ou `email` via coordenação/suporte. |
| **Anonimização / Eliminação (IV, VI)** | Execução da função SQL `public.anonimizar_usuario_lgpd(uid)` + remoção da conta no Supabase Auth (`auth.admin.deleteUser`). |
| **Revogação do Consentimento (IX)** | Botões no perfil para desativar Web Push / Expo Push (`ativo = false` ou `DELETE`) e desvincular Telegram (`telegram_chat_id = null`). |
| **Informação sobre compartilhamento (VII)** | Divulgação na Política de Privacidade da lista de operadores (`vendors.md`). |

## 3. Verificação de Identidade
- Solicitações autenticadas dentro do app usam `auth.uid()`.
- Solicitações externas ao Encarregado devem validar o e-mail institucional cadastrado antes de liberar ou apagar dados.
