-- ==============================================================================
-- CronoLab Migration 11: Privacidade real de anon, fuso Maceió, autoexclusão e lote
-- ==============================================================================

-- 1. Revogar SELECT na tabela inteira de anon e conceder APENAS colunas públicas
DO $$
DECLARE
  v_cols TEXT := '';
  v_col TEXT;
BEGIN
  IF to_regclass('public.aulas') IS NOT NULL THEN
    REVOKE SELECT ON public.aulas FROM anon;

    FOREACH v_col IN ARRAY ARRAY[
      'id', 'assunto', 'tipo_atividade', 'laboratorio', 'laboratorio_id',
      'horario_slot', 'data_inicio', 'data_fim', 'status',
      'is_revisao', 'tipo_revisao', 'tipo_revisao_label', 'is_prova',
      'liga', 'observacoes', 'origem', 'created_at', 'updated_at'
    ]
    LOOP
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'aulas' AND column_name = v_col
      ) THEN
        v_cols := v_cols || CASE WHEN v_cols = '' THEN '' ELSE ', ' END || quote_ident(v_col);
      END IF;
    END LOOP;

    IF v_cols <> '' THEN
      EXECUTE format('GRANT SELECT (%s) ON public.aulas TO anon', v_cols);
    END IF;
  END IF;
END $$;

-- 2. Corrigir fuso horário (America/Maceio) em ativo_ate na laboratorio_ocupado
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

  SELECT
    CASE WHEN a.status = 'aprovada' THEN 'aula_aprovada' ELSE 'aula_pendente' END,
    a.id::TEXT,
    a.assunto,
    a.status,
    CASE WHEN auth.uid() IS NULL THEN NULL ELSE a.professor_nome END,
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

-- 3. Autoexclusão por current_user_uid() em _inserir_notificacao_segura (suporta UID legado)
CREATE OR REPLACE FUNCTION public._inserir_notificacao_segura(
  p_dest_uid TEXT,
  p_tipo TEXT,
  p_titulo TEXT,
  p_corpo TEXT,
  p_aula_id TEXT DEFAULT NULL,
  p_evento_id TEXT DEFAULT NULL,
  p_detalhes JSONB DEFAULT NULL,
  p_dedupe_key TEXT DEFAULT NULL,
  p_prioridade TEXT DEFAULT 'normal'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_desabilitado BOOLEAN := FALSE;
  v_actor_uid TEXT := public.current_user_uid();
BEGIN
  IF p_dest_uid IS NULL OR (v_actor_uid IS NOT NULL AND p_dest_uid = v_actor_uid) OR p_dest_uid = auth.uid()::text THEN
    RETURN;
  END IF;

  SELECT (p_tipo = ANY(COALESCE(tipos_desabilitados, '{}')) OR NOT receber_in_app)
    INTO v_desabilitado
  FROM public.preferencias_notificacao
  WHERE user_uid = p_dest_uid;

  IF COALESCE(v_desabilitado, FALSE) AND p_prioridade <> 'urgente' AND p_tipo <> 'laboratorio_desativado' THEN
    RETURN;
  END IF;

  INSERT INTO public.notificacoes (
    destinatario_uid, tipo, titulo, corpo, aula_id, evento_id, detalhes, dedupe_key, prioridade
  ) VALUES (
    p_dest_uid, p_tipo, p_titulo, p_corpo, p_aula_id, p_evento_id, p_detalhes, p_dedupe_key, p_prioridade
  )
  ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END;
$$;

-- 4. Filtro preciso para eventual CHECK em notificacoes.tipo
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
        'aula_adicionada', 'aula_editada', 'aula_excluida',
        'evento_manutencao', 'aviso_normal', 'aviso_importante',
        'aviso_urgente', 'aprovacao_proposta', 'lembrete_aula',
        'laboratorio_desativado', 'laboratorio_ativado', 'aula_remanejada',
        'professor_alterado', 'conflito_detectado', 'designacao_tecnico', 'sistema'
      )
    );
  END IF;
END $$;

-- 5. RPC para importação em lote sem spam de notificações (1 resumo único)
CREATE OR REPLACE FUNCTION public.importar_aulas_em_lote(
  p_aulas JSONB,
  p_origem TEXT DEFAULT 'importacao'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_inseridas INT := 0;
  v_lote_id UUID := gen_random_uuid();
  v_actor_uid TEXT := public.current_user_uid();
  v_coord_uid TEXT;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem importar aulas em lote.';
  END IF;

  PERFORM set_config('cronolab.suprimir_notif_trigger', 'on', true);

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_aulas, '[]'::jsonb))
  LOOP
    INSERT INTO public.aulas (
      assunto, tipo_atividade, laboratorio, horario_slot,
      data_inicio, data_fim, status, proposto_por_uid, proposto_por_nome,
      professor_nome, observacoes, origem
    ) VALUES (
      COALESCE(v_item->>'assunto', 'Sem Título'),
      COALESCE(v_item->>'tipo_atividade', 'aula'),
      v_item->>'laboratorio',
      COALESCE(v_item->>'horario_slot', ''),
      (v_item->>'data_inicio')::timestamptz,
      (v_item->>'data_fim')::timestamptz,
      COALESCE(v_item->>'status', 'aprovada'),
      v_actor_uid,
      v_item->>'proposto_por_nome',
      v_item->>'professor_nome',
      v_item->>'observacoes',
      COALESCE(p_origem, 'importacao')
    );
    v_inseridas := v_inseridas + 1;
  END LOOP;

  IF v_inseridas > 0 AND to_regclass('public.notificacoes') IS NOT NULL THEN
    FOR v_coord_uid IN
      SELECT uid FROM public.users WHERE role IN ('coordenador', 'tecnico') AND status = 'aprovado'
    LOOP
      PERFORM public._inserir_notificacao_segura(
        v_coord_uid,
        'aula_adicionada',
        '📥 Importação de cronograma em lote',
        format('%s aula(s) foram importadas (%s).', v_inseridas, COALESCE(p_origem, 'importacao')),
        NULL,
        NULL,
        jsonb_build_object('lote_id', v_lote_id, 'quantidade', v_inseridas),
        format('lote:%s:%s', v_lote_id, v_coord_uid),
        'normal'
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object('inseridas', v_inseridas, 'lote_id', v_lote_id);
END;
$$;
