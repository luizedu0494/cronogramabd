-- ==============================================================================
-- CronoLab Fase 3: Ocupação Visível dos Laboratórios (Fonte Única no Banco)
-- Regras aplicadas: R6, R11 (usa GREATEST para tolerar registros legados invertidos)
-- ==============================================================================

-- 1. Verifica ocupação de UM laboratório em um intervalo
CREATE OR REPLACE FUNCTION public.laboratorio_ocupado(
  p_lab TEXT,
  p_inicio TIMESTAMPTZ,
  p_fim TIMESTAMPTZ,
  p_ignorar_aula UUID DEFAULT NULL
)
RETURNS TABLE (
  origem TEXT,
  id TEXT,
  titulo TEXT,
  status TEXT,
  professor_nome TEXT,
  inicio TIMESTAMPTZ,
  fim TIMESTAMPTZ,
  bloqueia BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Laboratório inativo
  SELECT
    'laboratorio_inativo'::TEXT,
    l.id::TEXT,
    COALESCE(l.motivo, 'Laboratório desativado')::TEXT,
    'inativo'::TEXT,
    NULL::TEXT,
    p_inicio,
    p_fim,
    TRUE
  FROM public.laboratorios l
  WHERE lower(trim(l.name)) = lower(trim(p_lab))
    AND (l.ativo = FALSE OR (l.ativo_ate IS NOT NULL AND (p_inicio AT TIME ZONE 'America/Maceio')::date > l.ativo_ate))

  UNION ALL

  -- Aulas aprovadas (bloqueia) e pendentes (sinaliza)
  SELECT
    CASE WHEN a.status = 'aprovada' THEN 'aula_aprovada' ELSE 'aula_pendente' END,
    a.id::TEXT,
    a.assunto,
    a.status,
    a.professor_nome,
    a.data_inicio,
    a.data_fim,
    (a.status = 'aprovada')
  FROM public.aulas a
  WHERE lower(trim(a.laboratorio)) = lower(trim(p_lab))
    AND a.status IN ('aprovada', 'pendente')
    AND (p_ignorar_aula IS NULL OR a.id <> p_ignorar_aula)
    AND tstzrange(
          a.data_inicio,
          GREATEST(COALESCE(a.data_fim, a.data_inicio + interval '1 minute'), a.data_inicio)
        )
     && tstzrange(p_inicio, GREATEST(p_fim, p_inicio + interval '1 minute'))

  UNION ALL

  -- Eventos de manutenção / feriados (campo texto ou tabela evento_laboratorios)
  SELECT
    'evento'::TEXT,
    e.id::TEXT,
    e.titulo,
    e.status,
    NULL::TEXT,
    e.data_inicio,
    e.data_fim,
    TRUE
  FROM public.eventos_manutencao e
  WHERE e.status <> 'cancelado'
    AND (
      lower(trim(COALESCE(e.laboratorio, ''))) IN (lower(trim(p_lab)), 'todos')
      OR EXISTS (
        SELECT 1 FROM public.evento_laboratorios el
        WHERE el.evento_id = e.id AND lower(trim(el.laboratorio)) = lower(trim(p_lab))
      )
    )
    AND tstzrange(e.data_inicio, GREATEST(e.data_fim, e.data_inicio + interval '1 minute'))
     && tstzrange(p_inicio, GREATEST(p_fim, p_inicio + interval '1 minute'))

  UNION ALL

  -- Períodos sem atividade
  SELECT
    'periodo_sem_atividade'::TEXT,
    p.id::TEXT,
    COALESCE(p.descricao, 'Período sem atividade')::TEXT,
    'ativo'::TEXT,
    NULL::TEXT,
    p.data_inicio,
    p.data_fim,
    TRUE
  FROM public.periodos_sem_atividade p
  WHERE tstzrange(p.data_inicio, GREATEST(p.data_fim, p.data_inicio + interval '1 minute'))
     && tstzrange(p_inicio, GREATEST(p_fim, p_inicio + interval '1 minute'));
$$;

-- 2. Lista ocupação de TODOS os laboratórios em uma janela (1 chamada para o seletor)
CREATE OR REPLACE FUNCTION public.listar_ocupacao_periodo(
  p_inicio TIMESTAMPTZ,
  p_fim TIMESTAMPTZ,
  p_ignorar_aula UUID DEFAULT NULL
)
RETURNS TABLE (
  laboratorio TEXT,
  origem TEXT,
  id TEXT,
  titulo TEXT,
  status TEXT,
  professor_nome TEXT,
  bloqueia BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.name AS laboratorio,
    o.origem,
    o.id,
    o.titulo,
    o.status,
    o.professor_nome,
    o.bloqueia
  FROM public.laboratorios l
  CROSS JOIN LATERAL public.laboratorio_ocupado(l.name, p_inicio, p_fim, p_ignorar_aula) o;
$$;
