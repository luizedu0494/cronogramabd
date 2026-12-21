-- P4: Defesa em profundidade (REVOKE EXECUTE), teto de lote, tratamento de conflito e listagem da lixeira

-- 1) Apenas usuários autenticados podem chamar as RPCs
REVOKE EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(uuid)          FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.restaurar_aulas_da_lixeira(uuid[])       FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.marcar_preparo_aula(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.confirmar_ciencia_designacao(uuid)       FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(uuid)          TO authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_preparo_aula(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_ciencia_designacao(uuid)       TO authenticated;

-- 2) Restaurar aula individual com mensagem útil em caso de conflito após a exclusão
CREATE OR REPLACE FUNCTION public.restaurar_aula_da_lixeira(p_aula_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.aulas_lixeira%ROWTYPE;
  v_uid text := public.current_user_uid();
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
    OR (r.excluido_por = v_uid AND r.excluido_em > now() - interval '15 minutes')
  ) THEN
    RAISE EXCEPTION 'Sem permissão para restaurar esta aula.';
  END IF;

  PERFORM set_config('cronolab.suprimir_notif_trigger', 'on', true);

  BEGIN
    INSERT INTO public.aulas
    SELECT * FROM jsonb_populate_record(NULL::public.aulas, r.snapshot)
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Não foi possível restaurar: o horário ou o laboratório pode ter sido ocupado depois da exclusão. (%)', SQLERRM;
  END;

  INSERT INTO public.aula_cursos (aula_id, curso)
    SELECT p_aula_id, unnest(r.cursos) ON CONFLICT DO NOTHING;

  INSERT INTO public.aula_tecnicos (aula_id, tecnico_uid)
    SELECT p_aula_id, unnest(r.tecnicos) ON CONFLICT DO NOTHING;

  DELETE FROM public.aulas_lixeira WHERE id = r.id;
  RETURN p_aula_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(uuid) TO authenticated;

-- 3) Lote com teto de 200 aulas
CREATE OR REPLACE FUNCTION public.restaurar_aulas_da_lixeira(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_count integer := 0;
BEGIN
  IF COALESCE(array_length(p_ids, 1), 0) > 200 THEN
    RAISE EXCEPTION 'Limite de 200 aulas por restauração.';
  END IF;

  FOREACH v_id IN ARRAY COALESCE(p_ids, '{}'::uuid[]) LOOP
    PERFORM public.restaurar_aula_da_lixeira(v_id);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.restaurar_aulas_da_lixeira(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurar_aulas_da_lixeira(uuid[]) TO authenticated;

-- 4) Listagem da lixeira (restrita à coordenação)
CREATE OR REPLACE FUNCTION public.listar_lixeira_aulas(p_limite integer DEFAULT 100)
RETURNS TABLE (
  aula_id uuid,
  assunto text,
  laboratorio text,
  data_inicio timestamptz,
  excluido_por text,
  excluido_em timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas a coordenação acessa a lixeira.';
  END IF;

  RETURN QUERY
  SELECT t.aula_id, t.assunto, t.laboratorio, t.data_inicio, t.excluido_por, t.excluido_em
  FROM (
    SELECT DISTINCT ON (l.aula_id)
           l.aula_id,
           (l.snapshot->>'assunto')::text            AS assunto,
           (l.snapshot->>'laboratorio')::text        AS laboratorio,
           (l.snapshot->>'data_inicio')::timestamptz AS data_inicio,
           l.excluido_por,
           l.excluido_em
    FROM public.aulas_lixeira l
    ORDER BY l.aula_id, l.excluido_em DESC
  ) t
  ORDER BY t.excluido_em DESC
  LIMIT LEAST(COALESCE(p_limite, 100), 200);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.listar_lixeira_aulas(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_lixeira_aulas(integer) TO authenticated;
