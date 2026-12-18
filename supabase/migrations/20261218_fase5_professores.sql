-- ==============================================================================
-- CronoLab Fase 5: Cadastro de Professores (Referência para Técnicos)
-- Regras aplicadas: R1, R2, R3, R7, R8, R9, R10
-- Decisões: #3 (oculto para visitante/anon), #4 (técnico pode sugerir)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.professores (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome               TEXT NOT NULL,
  email              TEXT,
  telefone           TEXT,
  observacao         TEXT,
  ativo              BOOLEAN NOT NULL DEFAULT TRUE,
  pendente_aprovacao BOOLEAN NOT NULL DEFAULT FALSE,
  sugerido_por       TEXT REFERENCES public.users(uid) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_professores_nome
  ON public.professores (lower(trim(nome)));

ALTER TABLE public.professores ENABLE ROW LEVEL SECURITY;

-- Decisão #3: apenas usuários autenticados (técnicos/coordenadores) veem professores
DROP POLICY IF EXISTS "professores_select_authenticated" ON public.professores;
CREATE POLICY "professores_select_authenticated"
  ON public.professores FOR SELECT
  TO authenticated
  USING (ativo = TRUE OR public.is_coordenador() OR sugerido_por = auth.uid()::text);

DROP POLICY IF EXISTS "professores_write_coord" ON public.professores;
CREATE POLICY "professores_write_coord"
  ON public.professores FOR ALL
  TO authenticated
  USING (public.is_coordenador())
  WITH CHECK (public.is_coordenador());

-- Coluna opcional aulas.professor_id + backfill a partir de aulas.professor_nome
ALTER TABLE public.aulas
  ADD COLUMN IF NOT EXISTS professor_id UUID REFERENCES public.professores(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_aulas_professor_id ON public.aulas (professor_id);

INSERT INTO public.professores (nome, ativo, pendente_aprovacao)
SELECT DISTINCT ON (lower(trim(professor_nome)))
  trim(professor_nome),
  TRUE,
  FALSE
FROM public.aulas
WHERE professor_nome IS NOT NULL AND trim(professor_nome) <> ''
ON CONFLICT (lower(trim(nome))) DO NOTHING;

UPDATE public.aulas a
SET professor_id = p.id
FROM public.professores p
WHERE a.professor_nome IS NOT NULL
  AND lower(trim(a.professor_nome)) = lower(trim(p.nome))
  AND a.professor_id IS NULL;

-- RPC 1: Criar professor (coordenador)
CREATE OR REPLACE FUNCTION public.criar_professor(
  p_nome TEXT,
  p_email TEXT DEFAULT NULL,
  p_telefone TEXT DEFAULT NULL,
  p_observacao TEXT DEFAULT NULL
)
RETURNS public.professores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome TEXT := trim(COALESCE(p_nome, ''));
  v_row public.professores;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem cadastrar professores.';
  END IF;

  IF v_nome = '' THEN
    RAISE EXCEPTION 'Nome do professor é obrigatório.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.professores WHERE lower(trim(nome)) = lower(v_nome)) THEN
    RAISE EXCEPTION 'Já existe um professor cadastrado com o nome "%".', v_nome;
  END IF;

  INSERT INTO public.professores (nome, email, telefone, observacao, ativo, pendente_aprovacao)
  VALUES (
    v_nome,
    NULLIF(trim(COALESCE(p_email, '')), ''),
    NULLIF(trim(COALESCE(p_telefone, '')), ''),
    NULLIF(trim(COALESCE(p_observacao, '')), ''),
    TRUE,
    FALSE
  )
  RETURNING * INTO v_row;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('professor_criado', 'professores', jsonb_build_object('id', v_row.id, 'nome', v_row.nome, 'por', auth.uid()::text));
  END IF;

  RETURN v_row;
END;
$$;

-- RPC 2: Sugerir professor (técnico / autenticado — Decisão #4)
CREATE OR REPLACE FUNCTION public.sugerir_professor(p_nome TEXT)
RETURNS public.professores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome TEXT := trim(COALESCE(p_nome, ''));
  v_row public.professores;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária para sugerir professor.';
  END IF;

  IF v_nome = '' THEN
    RAISE EXCEPTION 'Nome do professor é obrigatório.';
  END IF;

  SELECT * INTO v_row FROM public.professores WHERE lower(trim(nome)) = lower(v_nome) LIMIT 1;
  IF FOUND THEN
    RETURN v_row;
  END IF;

  INSERT INTO public.professores (nome, ativo, pendente_aprovacao, sugerido_por)
  VALUES (v_nome, FALSE, TRUE, auth.uid()::text)
  RETURNING * INTO v_row;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('professor_sugerido', 'professores', jsonb_build_object('id', v_row.id, 'nome', v_row.nome, 'por', auth.uid()::text));
  END IF;

  RETURN v_row;
END;
$$;

-- RPC 3: Aprovar sugestão de professor (coordenador)
CREATE OR REPLACE FUNCTION public.aprovar_professor(p_id UUID)
RETURNS public.professores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.professores;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem aprovar professores.';
  END IF;

  UPDATE public.professores
  SET ativo = TRUE, pendente_aprovacao = FALSE, updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Professor não encontrado.';
  END IF;

  RETURN v_row;
END;
$$;

-- RPC 4: Editar professor (atualiza professor_nome em aulas)
CREATE OR REPLACE FUNCTION public.editar_professor(
  p_id UUID,
  p_nome TEXT,
  p_email TEXT DEFAULT NULL,
  p_telefone TEXT DEFAULT NULL,
  p_observacao TEXT DEFAULT NULL
)
RETURNS public.professores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.professores;
  v_nome TEXT := trim(COALESCE(p_nome, ''));
  v_row public.professores;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem editar professores.';
  END IF;

  SELECT * INTO v_old FROM public.professores WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Professor não encontrado.';
  END IF;

  IF v_nome = '' THEN
    RAISE EXCEPTION 'Nome do professor é obrigatório.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.professores WHERE lower(trim(nome)) = lower(v_nome) AND id <> p_id) THEN
    RAISE EXCEPTION 'Já existe outro professor chamado "%".', v_nome;
  END IF;

  UPDATE public.professores
  SET nome = v_nome,
      email = NULLIF(trim(COALESCE(p_email, '')), ''),
      telefone = NULLIF(trim(COALESCE(p_telefone, '')), ''),
      observacao = NULLIF(trim(COALESCE(p_observacao, '')), ''),
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF lower(trim(v_old.nome)) <> lower(v_nome) THEN
    UPDATE public.aulas SET professor_nome = v_nome WHERE professor_id = p_id;
  END IF;

  RETURN v_row;
END;
$$;

-- RPC 5: Desativar professor (opcionalmente substitui em aulas futuras)
CREATE OR REPLACE FUNCTION public.desativar_professor(
  p_id UUID,
  p_substituto_id UUID DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.professores;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem desativar professores.';
  END IF;

  IF p_substituto_id IS NOT NULL THEN
    SELECT * INTO v_sub FROM public.professores WHERE id = p_substituto_id AND ativo = TRUE;
    IF NOT FOUND OR v_sub.id = p_id THEN
      RAISE EXCEPTION 'Professor substituto inválido ou inativo.';
    END IF;

    UPDATE public.aulas
    SET professor_id = v_sub.id,
        professor_nome = v_sub.nome,
        updated_at = NOW()
    WHERE professor_id = p_id AND data_inicio >= NOW();
  END IF;

  UPDATE public.professores
  SET ativo = FALSE, pendente_aprovacao = FALSE, updated_at = NOW()
  WHERE id = p_id;
END;
$$;

-- RPC 6: Mesclar professores duplicados (A -> B em transação única)
CREATE OR REPLACE FUNCTION public.mesclar_professores(
  p_origem_id UUID,
  p_destino_id UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dest public.professores;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem mesclar professores.';
  END IF;

  IF p_origem_id = p_destino_id THEN
    RAISE EXCEPTION 'Origem e destino não podem ser iguais.';
  END IF;

  SELECT * INTO v_dest FROM public.professores WHERE id = p_destino_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Professor de destino não encontrado.';
  END IF;

  UPDATE public.aulas
  SET professor_id = v_dest.id,
      professor_nome = v_dest.nome,
      updated_at = NOW()
  WHERE professor_id = p_origem_id;

  UPDATE public.professores
  SET ativo = FALSE,
      observacao = COALESCE(observacao || E'\n', '') || 'Unificado em: ' || v_dest.nome,
      updated_at = NOW()
  WHERE id = p_origem_id;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('professor_mesclado', 'professores', jsonb_build_object(
      'origem_id', p_origem_id, 'destino_id', p_destino_id, 'por', auth.uid()::text
    ));
  END IF;
END;
$$;
