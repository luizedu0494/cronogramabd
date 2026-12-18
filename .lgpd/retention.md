# Matriz de Retenção, Expurgo e Anonimização (`retention.md`) — CronoLab

> **Etapa:** F9 (`lgpd-retention-erasure`) | **Data:** 2026-12-18 | **Base:** Art. 15 e Art. 16 da LGPD

| Tabela / Dado | Prazo de Retenção | Ação ao Término | Base / Justificativa | Implementação SQL |
| :--- | :--- | :--- | :--- | :--- |
| `public.users` | Enquanto ativo o vínculo acadêmico/funcional | Anonimização (`name = 'Usuário Removido'`, remoção de `email`, `photo_url`, `telegram_chat_id`) | Art. 15, I e III + Art. 16, IV | `anonimizar_usuario_lgpd(uid)` |
| `public.aulas` (`proposto_por_nome`, `tecnicos[]`) | Histórico operacional preservado sem identificação pessoal após saída | Substituir `proposto_por_nome` por `'Usuário Removido'` e `proposto_por_uid = NULL` | Art. 16, IV (uso exclusivo sem identificação) | `anonimizar_usuario_lgpd(uid)` |
| `public.eventos_manutencao` (`criado_por_nome`) | Histórico operacional | Substituir `criado_por_nome` por `'Usuário Removido'` e `criado_por_uid = NULL` | Art. 16, IV | `anonimizar_usuario_lgpd(uid)` |
| `public.notificacoes` (lidas) | **90 dias** após `criada_em` | Exclusão definitiva (`DELETE`) | Minimização (Art. 6º, III) | `expurgar_dados_expirados_lgpd()` |
| `public.logs` | **180 dias** após `created_at` | Exclusão definitiva (`DELETE`) | Segurança / LIA (Art. 7º, IX) | `expurgar_dados_expirados_lgpd()` |
| `public.telegram_vinculos_pendentes` | **24 horas** após `created_at` | Exclusão definitiva (`DELETE`) | Código temporário de vinculação | `expurgar_dados_expirados_lgpd()` |
| `public.push_subscriptions` / `push_tokens_mobile` | Enquanto consentimento ativo | Remoção imediata na revogação ou exclusão de conta | Art. 18, IX (revogação do consentimento) | `anonimizar_usuario_lgpd(uid)` |
