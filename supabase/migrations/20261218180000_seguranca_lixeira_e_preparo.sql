-- ==============================================================================
-- CronoLab Fase 1 (v3): Segurança em Lixeira de Aulas e Preparo (§2.1 e §2.2)
-- ==============================================================================

-- 1. Tabela de lixeira no servidor (sem policy pública de leitura)
CREATE TABLE IF NOT EXISTS public.aulas_lixeira (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aula_id      UUID NOT NULL,
  snapshot     JSONB NOT NULL,
  cursos       TEXT[] NOT NULL DEFAULT '{}',
  tecnicos     TEXT[] NOT NULL DEFAULT '{}',
  excluido_por TEXT,
  excluido_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_aulas_lixeira_aula_id
  ON public.aulas_lixeira (aula_id, excluido_em DESC);

ALTER TABLE public.aulas_lixeira ENABLE ROW LEVEL SECURITY;

-- 2. Trigger BEFORE DELETE em public.aulas para gravar snapshot no servidor
CREATE OR REPLACE FUNCTION public.trg_aula_para_lixeira()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.aulas_lixeira (aula_id, snapshot, cursos, tecnicos, excluido_por)
  VALUES (
    OLD.id,
    to_jsonb(OLD),
    COALESCE((SELECT array_agg(curso) FROM public.aula_cursos WHERE aula_id = OLD.id), '{}'::text[]),
    COALESCE((SELECT array_agg(tecnico_uid) FROM public.aula_tecnicos WHERE aula_id = OLD.id), '{}'::text[]),
    public.current_user_uid()
  );
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS aulas_antes_delete_lixeira ON public.aulas;
CREATE TRIGGER aulas_antes_delete_lixeira
  BEFORE DELETE ON public.aulas
  FOR EACH ROW EXECUTE FUNCTION public.trg_aula_para_lixeira();

-- 3. Remover RPC antiga que aceitava JSONB arbitrário do cliente
DROP FUNCTION IF EXISTS public.restaurar_aula(JSONB, TEXT[], TEXT[]);

-- 4. RPC segura para restaurar aula a partir do snapshot no servidor
CREATE OR REPLACE FUNCTION public.restaurar_aula_da_lixeira(p_aula_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.aulas_lixeira%ROWTYPE;
  v_uid TEXT := public.current_user_uid();
BEGIN
  SELECT * INTO r
  FROM public.aulas_lixeira
  WHERE aula_id = p_aula_id
  ORDER BY excluido_em DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aula não encontrada na lixeira.';
  END IF;

  IF NOT (
    public.is_coordenador()
    OR (r.excluido_por IS NOT NULL AND r.excluido_por = v_uid AND r.excluido_em > NOW() - INTERVAL '15 minutes')
  ) THEN
    RAISE EXCEPTION 'Sem permissão para restaurar esta aula.';
  END IF;

  PERFORM set_config('cronolab.suprimir_notif_trigger', 'on', true);

  INSERT INTO public.aulas
  SELECT * FROM jsonb_populate_record(NULL::public.aulas, r.snapshot)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.aula_cursos (aula_id, curso)
  SELECT p_aula_id, unnest(r.cursos)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.aula_tecnicos (aula_id, tecnico_uid)
  SELECT p_aula_id, unnest(r.tecnicos)
  ON CONFLICT DO NOTHING;

  DELETE FROM public.aulas_lixeira WHERE id = r.id;

  RETURN p_aula_id;
END;
$$;

-- 5. RPC atômica para restaurar múltiplas aulas em lote
CREATE OR REPLACE FUNCTION public.restaurar_aulas_da_lixeira(p_ids UUID[])
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_count INTEGER := 0;
BEGIN
  FOREACH v_id IN ARRAY COALESCE(p_ids, '{}'::uuid[])
  LOOP
    PERFORM public.restaurar_aula_da_lixeira(v_id);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- 6. Endurecer marcar_preparo_aula (somente coordenador ou técnico designado na aula)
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
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  IF NOT (
    public.is_coordenador()
    OR EXISTS (
      SELECT 1 FROM public.aula_tecnicos
      WHERE aula_id = p_aula_id AND tecnico_uid = v_uid
    )
  ) THEN
    RAISE EXCEPTION 'Apenas coordenação ou técnico designado pode marcar o preparo.';
  END IF;

  UPDATE public.aulas
  SET
    preparado = COALESCE(p_preparado, FALSE),
    preparado_por = CASE WHEN COALESCE(p_preparado, FALSE) THEN v_uid ELSE NULL END,
    preparado_em = CASE WHEN COALESCE(p_preparado, FALSE) THEN NOW() ELSE NULL END,
    materiais = COALESCE(p_materiais, materiais)
  WHERE id = p_aula_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aula não encontrada.';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurar_aulas_da_lixeira(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_preparo_aula(UUID, BOOLEAN, TEXT) TO authenticated;

-- 7. Limpeza automática de itens da lixeira com +30 dias via pg_cron
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'limpar-lixeira-aulas';

    PERFORM cron.schedule(
      'limpar-lixeira-aulas',
      '15 6 * * *',
      $cron$DELETE FROM public.aulas_lixeira WHERE excluido_em < NOW() - INTERVAL '30 days';$cron$
    );
  END IF;
END $$;
