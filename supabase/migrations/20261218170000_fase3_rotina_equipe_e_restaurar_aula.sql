-- ==============================================================================
-- CronoLab Fase 3: Checklist de Preparo (Q24), Ciência (Q26) e Restauração Atômica (§2.6)
-- ==============================================================================

-- 1. Checklist de preparo em public.aulas (Q24)
ALTER TABLE public.aulas
  ADD COLUMN IF NOT EXISTS materiais TEXT,
  ADD COLUMN IF NOT EXISTS preparado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS preparado_por TEXT,
  ADD COLUMN IF NOT EXISTS preparado_em TIMESTAMPTZ;

-- 2. Confirmação de ciência em public.aula_tecnicos (Q26)
ALTER TABLE public.aula_tecnicos
  ADD COLUMN IF NOT EXISTS ciente_em TIMESTAMPTZ;

-- 3. RPC para técnico confirmar ciência da designação
CREATE OR REPLACE FUNCTION public.confirmar_ciencia_designacao(p_aula_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid TEXT := public.current_user_uid();
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  UPDATE public.aula_tecnicos
  SET ciente_em = v_now
  WHERE aula_id = p_aula_id
    AND tecnico_uid = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Designação não encontrada para este usuário.';
  END IF;

  RETURN v_now;
END;
$$;

-- 4. RPC para marcar/desmarcar preparo da aula
CREATE OR REPLACE FUNCTION public.marcar_preparo_aula(
  p_aula_id UUID,
  p_preparado BOOLEAN,
  p_materiais TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid TEXT := public.current_user_uid();
BEGIN
  IF NOT public.is_equipe_aprovada() THEN
    RAISE EXCEPTION 'Apenas equipe aprovada pode atualizar preparo de aula.';
  END IF;

  UPDATE public.aulas
  SET
    preparado = COALESCE(p_preparado, FALSE),
    preparado_por = CASE WHEN COALESCE(p_preparado, FALSE) THEN v_uid ELSE NULL END,
    preparado_em = CASE WHEN COALESCE(p_preparado, FALSE) THEN NOW() ELSE NULL END,
    materiais = COALESCE(p_materiais, materiais)
  WHERE id = p_aula_id;
END;
$$;

-- 5. RPC atômica para restaurar aula excluída via Desfazer (suprimindo spam de notificação)
CREATE OR REPLACE FUNCTION public.restaurar_aula(
  p_aula JSONB,
  p_cursos TEXT[] DEFAULT '{}',
  p_tecnicos TEXT[] DEFAULT '{}'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_curso TEXT;
  v_tec TEXT;
BEGIN
  IF NOT public.is_equipe_aprovada() THEN
    RAISE EXCEPTION 'Apenas equipe aprovada pode restaurar aulas.';
  END IF;

  PERFORM set_config('cronolab.suprimir_notif_trigger', 'on', true);

  INSERT INTO public.aulas
  SELECT * FROM jsonb_populate_record(NULL::public.aulas, p_aula)
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    v_id := (p_aula->>'id')::uuid;
  END IF;

  FOREACH v_curso IN ARRAY COALESCE(p_cursos, '{}'::text[])
  LOOP
    INSERT INTO public.aula_cursos (aula_id, curso)
    VALUES (v_id, v_curso)
    ON CONFLICT DO NOTHING;
  END LOOP;

  FOREACH v_tec IN ARRAY COALESCE(p_tecnicos, '{}'::text[])
  LOOP
    INSERT INTO public.aula_tecnicos (aula_id, tecnico_uid)
    VALUES (v_id, v_tec)
    ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirmar_ciencia_designacao(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_preparo_aula(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurar_aula(JSONB, TEXT[], TEXT[]) TO authenticated;
