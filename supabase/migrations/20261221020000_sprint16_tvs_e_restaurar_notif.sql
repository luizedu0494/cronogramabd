-- Sprint 16: Notificação ao restaurar (P6), filtros de TV em avisos (P7) e heartbeat das TVs (Q59)

-- 1) Incluir 'aula_restaurada' no CHECK de notificacoes.tipo
DO $$
DECLARE
  v_cname TEXT;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.notificacoes'::regclass
    AND contype = 'c'
    AND (
      conname = 'notificacoes_tipo_check'
      OR pg_get_constraintdef(oid) ~* 'CHECK\s*\(\s*\(?tipo\s+IN'
    )
  LIMIT 1;

  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.notificacoes DROP CONSTRAINT %I', v_cname);
    ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (
      tipo IN (
        'aula_adicionada', 'aula_editada', 'aula_excluida', 'aula_restaurada',
        'evento_manutencao', 'aviso_normal', 'aviso_importante',
        'aviso_urgente', 'aprovacao_proposta', 'lembrete_aula',
        'laboratorio_desativado', 'laboratorio_ativado', 'aula_remanejada',
        'professor_alterado', 'conflito_detectado', 'designacao_tecnico', 'sistema'
      )
    );
  END IF;
END $$;

-- 2) P6: Notificar coordenação e técnicos designados ao restaurar aula da lixeira
CREATE OR REPLACE FUNCTION public.restaurar_aula_da_lixeira(p_aula_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.aulas_lixeira%ROWTYPE;
  v_uid text := public.current_user_uid();
  v_assunto text;
  v_lab text;
  v_dest text;
  v_dedupe text;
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

  v_assunto := COALESCE(r.snapshot->>'assunto', 'Aula');
  v_lab     := COALESCE(r.snapshot->>'laboratorio', 'Laboratório');
  v_dedupe  := 'restaurada:' || p_aula_id::text || ':' || floor(extract(epoch FROM now()))::text;

  FOR v_dest IN
    SELECT DISTINCT u.uid
    FROM public.users u
    WHERE u.status = 'aprovado'
      AND (u.role = 'coordenador' OR u.uid = ANY(r.tecnicos))
  LOOP
    PERFORM public._inserir_notificacao_segura(
      v_dest,
      'aula_restaurada',
      'Aula restaurada no cronograma',
      format('A aula "%s" (%s) voltou ao cronograma.', v_assunto, v_lab),
      p_aula_id::text,
      NULL,
      jsonb_build_object('assunto', v_assunto, 'laboratorio', v_lab),
      v_dedupe || ':' || v_dest,
      'normal'
    );
  END LOOP;

  RETURN p_aula_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurar_aula_da_lixeira(uuid) TO authenticated;

-- 3) P7: Colunas de exibição em TV e validade em avisos
ALTER TABLE public.avisos ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;
ALTER TABLE public.avisos ADD COLUMN IF NOT EXISTS exibir_tv boolean NOT NULL DEFAULT true;
ALTER TABLE public.avisos ADD COLUMN IF NOT EXISTS expira_em timestamptz;

-- 4) Q59: Heartbeat das TVs online
CREATE TABLE IF NOT EXISTS public.painel_heartbeat (
  id text PRIMARY KEY,
  rotulo text NOT NULL,
  visto_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.painel_heartbeat ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "painel_heartbeat_select_equipe" ON public.painel_heartbeat;
CREATE POLICY "painel_heartbeat_select_equipe"
  ON public.painel_heartbeat FOR SELECT
  TO authenticated
  USING (public.is_equipe_aprovada());

CREATE OR REPLACE FUNCTION public.registrar_heartbeat(p_id text, p_rotulo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id text := left(trim(COALESCE(p_id, '')), 120);
  v_rotulo text := left(trim(COALESCE(p_rotulo, 'Painel TV')), 120);
BEGIN
  IF v_id = '' THEN RETURN; END IF;
  INSERT INTO public.painel_heartbeat (id, rotulo, visto_em)
  VALUES (v_id, v_rotulo, now())
  ON CONFLICT (id) DO UPDATE
    SET rotulo = EXCLUDED.rotulo,
        visto_em = now();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.registrar_heartbeat(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_heartbeat(text, text) TO anon, authenticated;
