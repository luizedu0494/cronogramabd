-- Backfill seguro de grupo_id para aulas e eventos antigos em múltiplos laboratórios
-- Remove eventual sobrecarga ambígua de _inserir_notificacao_segura (9 args vs 10 args) e suprime triggers.

DROP FUNCTION IF EXISTS public._inserir_notificacao_segura(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT);

DO $$
BEGIN
  PERFORM set_config('cronolab.suprimir_notif_trigger', 'on', true);

  -- 1) Aulas antigas com mesmo assunto, data_inicio, horario_slot, status e proponente em 2+ labs
  WITH grupos_aulas AS (
    SELECT
      lower(trim(assunto)) AS k_assunto,
      data_inicio AS k_inicio,
      COALESCE(horario_slot, '') AS k_slot,
      status AS k_status,
      COALESCE(proposto_por_uid, '') AS k_prop,
      gen_random_uuid() AS novo_grupo_id
    FROM public.aulas
    WHERE grupo_id IS NULL
      AND assunto IS NOT NULL
      AND trim(assunto) <> ''
    GROUP BY 1, 2, 3, 4, 5
    HAVING COUNT(*) > 1 AND COUNT(DISTINCT laboratorio) > 1
  )
  UPDATE public.aulas a
  SET grupo_id = g.novo_grupo_id
  FROM grupos_aulas g
  WHERE a.grupo_id IS NULL
    AND lower(trim(a.assunto)) = g.k_assunto
    AND a.data_inicio = g.k_inicio
    AND COALESCE(a.horario_slot, '') = g.k_slot
    AND a.status = g.k_status
    AND COALESCE(a.proposto_por_uid, '') = g.k_prop;

  -- 2) Eventos antigos (ex.: Giro) com mesmo titulo, tipo, data_inicio, horario_slot e criador em 2+ labs
  WITH grupos_eventos AS (
    SELECT
      lower(trim(titulo)) AS k_titulo,
      tipo AS k_tipo,
      data_inicio AS k_inicio,
      COALESCE(horario_slot, '') AS k_slot,
      COALESCE(criado_por_uid, '') AS k_criador,
      gen_random_uuid() AS novo_grupo_id
    FROM public.eventos_manutencao
    WHERE grupo_id IS NULL
      AND titulo IS NOT NULL
      AND trim(titulo) <> ''
    GROUP BY 1, 2, 3, 4, 5
    HAVING COUNT(*) > 1 AND COUNT(DISTINCT laboratorio) > 1
  )
  UPDATE public.eventos_manutencao e
  SET grupo_id = g.novo_grupo_id
  FROM grupos_eventos g
  WHERE e.grupo_id IS NULL
    AND lower(trim(e.titulo)) = g.k_titulo
    AND e.tipo = g.k_tipo
    AND e.data_inicio = g.k_inicio
    AND COALESCE(e.horario_slot, '') = g.k_slot
    AND COALESCE(e.criado_por_uid, '') = g.k_criador;
END $$;
