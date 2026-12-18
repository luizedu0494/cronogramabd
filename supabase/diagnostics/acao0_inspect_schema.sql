-- ==============================================================================
-- Ação 0 (Diagnóstico Somente Leitura): Conferir Schema Real no Supabase
-- Execute no SQL Editor do Supabase e compartilhe os resultados antes da Fase 1.
-- ==============================================================================

-- 1. Listar todas as tabelas existentes no schema public
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;

-- 2. Conferir colunas das tabelas principais (aulas, eventos_manutencao, notificacoes, users)
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('aulas', 'eventos_manutencao', 'notificacoes', 'users', 'aula_cursos', 'aula_tecnicos')
ORDER BY table_name, ordinal_position;

-- 3. Verificar constraints UNIQUE, CHECK e Foreign Keys existentes
SELECT tc.table_name, tc.constraint_name, tc.constraint_type
FROM information_schema.table_constraints tc
WHERE tc.table_schema = 'public'
  AND tc.table_name IN ('aulas', 'eventos_manutencao', 'notificacoes', 'users')
ORDER BY tc.table_name, tc.constraint_type;

-- 4. Verificar se existem aulas aprovadas com sobreposição de horário no mesmo laboratório
SELECT a.id AS aula_a, b.id AS aula_b, a.laboratorio, a.data_inicio, a.data_fim
FROM public.aulas a
JOIN public.aulas b
  ON a.laboratorio = b.laboratorio
 AND a.id < b.id
 AND a.status = 'aprovada'
 AND b.status = 'aprovada'
 AND tstzrange(
       a.data_inicio,
       GREATEST(COALESCE(a.data_fim, a.data_inicio + interval '1 minute'), a.data_inicio)
     )
  && tstzrange(
       b.data_inicio,
       GREATEST(COALESCE(b.data_fim, b.data_inicio + interval '1 minute'), b.data_inicio)
     );

-- 5. Identificar registros com data_fim menor que data_inicio (causa do erro 22000)
SELECT id, assunto, laboratorio, status, data_inicio, data_fim
FROM public.aulas
WHERE data_fim IS NOT NULL AND data_fim < data_inicio;
