-- ==============================================================================
-- CronoLab Fase 2: RPCs de Gestão Dinâmica de Laboratórios (Somente Coordenador)
-- Regras aplicadas: R1, R2, R3, R7, R8, R9, R10
-- ==============================================================================

-- 1. Criar laboratório (com opção de criar novo tipo inline)
CREATE OR REPLACE FUNCTION public.criar_laboratorio(
  p_name TEXT,
  p_tipo TEXT,
  p_sigla TEXT DEFAULT NULL,
  p_ordem INT DEFAULT 0,
  p_novo_tipo_name TEXT DEFAULT NULL
)
RETURNS public.laboratorios
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := trim(COALESCE(p_name, ''));
  v_tipo TEXT := trim(COALESCE(p_tipo, ''));
  v_slug TEXT;
  v_row public.laboratorios;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem criar laboratórios.';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Nome do laboratório é obrigatório.';
  END IF;

  -- R8: unicidade case-insensitive
  IF EXISTS (SELECT 1 FROM public.laboratorios WHERE lower(trim(name)) = lower(v_name)) THEN
    RAISE EXCEPTION 'Já existe um laboratório chamado "%".', v_name;
  END IF;

  -- Novo tipo opcional
  IF p_novo_tipo_name IS NOT NULL AND trim(p_novo_tipo_name) <> '' THEN
    v_tipo := regexp_replace(lower(trim(p_novo_tipo_name)), '[^a-z0-9]+', '_', 'g');
    v_tipo := trim(both '_' from v_tipo);
    INSERT INTO public.tipos_laboratorio (id, name, ordem)
    VALUES (v_tipo, trim(p_novo_tipo_name), (SELECT COALESCE(MAX(ordem), 0) + 1 FROM public.tipos_laboratorio))
    ON CONFLICT (id) DO NOTHING;
  ELSIF v_tipo = '' THEN
    RAISE EXCEPTION 'Tipo do laboratório é obrigatório.';
  END IF;

  v_slug := regexp_replace(lower(v_name), '[^a-z0-9]+', '_', 'g');
  v_slug := trim(both '_' from v_slug);
  IF v_slug = '' OR EXISTS (SELECT 1 FROM public.laboratorios WHERE slug = v_slug) THEN
    v_slug := v_slug || '_' || substr(gen_random_uuid()::text, 1, 6);
  END IF;

  INSERT INTO public.laboratorios (slug, name, tipo, sigla, ordem, ativo)
  VALUES (v_slug, v_name, v_tipo, NULLIF(trim(COALESCE(p_sigla, '')), ''), COALESCE(p_ordem, 0), TRUE)
  RETURNING * INTO v_row;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('laboratorio_criado', 'laboratorios', jsonb_build_object(
      'id', v_row.id, 'name', v_row.name, 'tipo', v_row.tipo, 'por', auth.uid()::text
    ));
  END IF;

  RETURN v_row;
END;
$$;

-- 2. Editar laboratório (Decisão #2: renomear atualiza aulas/eventos antigos na mesma transação)
CREATE OR REPLACE FUNCTION public.editar_laboratorio(
  p_id INT,
  p_name TEXT,
  p_tipo TEXT,
  p_sigla TEXT DEFAULT NULL,
  p_ordem INT DEFAULT 0
)
RETURNS public.laboratorios
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.laboratorios;
  v_new_name TEXT := trim(COALESCE(p_name, ''));
  v_row public.laboratorios;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem editar laboratórios.';
  END IF;

  SELECT * INTO v_old FROM public.laboratorios WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laboratório não encontrado.';
  END IF;

  IF v_new_name = '' THEN
    RAISE EXCEPTION 'Nome do laboratório é obrigatório.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.laboratorios
    WHERE lower(trim(name)) = lower(v_new_name) AND id <> p_id
  ) THEN
    RAISE EXCEPTION 'Já existe outro laboratório chamado "%".', v_new_name;
  END IF;

  UPDATE public.laboratorios
  SET name = v_new_name,
      tipo = trim(COALESCE(p_tipo, tipo)),
      sigla = NULLIF(trim(COALESCE(p_sigla, '')), ''),
      ordem = COALESCE(p_ordem, ordem),
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_row;

  -- Se houve mudança de nome, atualiza registros históricos na mesma transação (Decisão #2 / R3 / R7)
  IF lower(trim(v_old.name)) <> lower(v_new_name) THEN
    IF to_regclass('public.aulas') IS NOT NULL THEN
      UPDATE public.aulas
      SET laboratorio = v_new_name,
          laboratorio_id = COALESCE(laboratorio_id, p_id)
      WHERE laboratorio_id = p_id OR lower(trim(laboratorio)) = lower(trim(v_old.name));
    END IF;

    IF to_regclass('public.eventos_manutencao') IS NOT NULL THEN
      UPDATE public.eventos_manutencao
      SET laboratorio = v_new_name
      WHERE lower(trim(laboratorio)) = lower(trim(v_old.name));
    END IF;

    IF to_regclass('public.evento_laboratorios') IS NOT NULL THEN
      UPDATE public.evento_laboratorios
      SET laboratorio = v_new_name
      WHERE lower(trim(laboratorio)) = lower(trim(v_old.name));
    END IF;
  END IF;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('laboratorio_editado', 'laboratorios', jsonb_build_object(
      'id', p_id, 'antes', v_old.name, 'depois', v_new_name, 'por', auth.uid()::text
    ));
  END IF;

  RETURN v_row;
END;
$$;

-- 3. Reativar laboratório
CREATE OR REPLACE FUNCTION public.reativar_laboratorio(p_id INT)
RETURNS public.laboratorios
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.laboratorios;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem reativar laboratórios.';
  END IF;

  UPDATE public.laboratorios
  SET ativo = TRUE,
      ativo_ate = NULL,
      desativado_em = NULL,
      desativado_por = NULL,
      motivo = NULL,
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laboratório não encontrado.';
  END IF;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('laboratorio_reativado', 'laboratorios', jsonb_build_object(
      'id', v_row.id, 'name', v_row.name, 'por', auth.uid()::text
    ));
  END IF;

  RETURN v_row;
END;
$$;

-- 4. Excluir laboratório SOMENTE se não tiver nenhum histórico (R2)
CREATE OR REPLACE FUNCTION public.excluir_laboratorio_sem_historico(p_id INT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lab public.laboratorios;
  v_em_uso BOOLEAN := FALSE;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem excluir laboratórios.';
  END IF;

  SELECT * INTO v_lab FROM public.laboratorios WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laboratório não encontrado.';
  END IF;

  IF to_regclass('public.aulas') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.aulas
      WHERE laboratorio_id = p_id OR lower(trim(laboratorio)) = lower(trim(v_lab.name))
    ) INTO v_em_uso;
  END IF;

  IF NOT v_em_uso AND to_regclass('public.eventos_manutencao') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.eventos_manutencao
      WHERE lower(trim(laboratorio)) = lower(trim(v_lab.name))
    ) INTO v_em_uso;
  END IF;

  IF v_em_uso THEN
    RAISE EXCEPTION 'Este laboratório possui histórico de aulas ou eventos. Use "Desativar" em vez de excluir.';
  END IF;

  DELETE FROM public.laboratorios WHERE id = p_id;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('laboratorio_excluido', 'laboratorios', jsonb_build_object(
      'id', p_id, 'name', v_lab.name, 'por', auth.uid()::text
    ));
  END IF;
END;
$$;
