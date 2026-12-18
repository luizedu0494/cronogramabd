-- ==============================================================================
-- CronoLab Migration 10: Remediação de Segurança, Privacidade e Lógica de RPCs
-- Cobre:
--  1. Garantia de aulas.professor_nome em ambientes novos
--  2. is_coordenador() / current_user_uid() / is_equipe_aprovada()
--  3. RLS estrita em aulas (INSERT/UPDATE/DELETE por papel/autoria)
--  4. Privacidade de professor/proponente para anon (REVOKE colunas + RPCs)
--  5. Supressão de spam de triggers em lote + aprovações só para proponente
--  6. Suporte a ativo_ate e tratamento de eventos em desativar_laboratorio
--  7. Validação de destino ativo em mesclar_professores
--  8. Atualização condicional de eventual CHECK em notificacoes.tipo
-- ==============================================================================

-- 1. Garantir colunas em ambientes novos (idempotente)
ALTER TABLE public.aulas
  ADD COLUMN IF NOT EXISTS professor_nome TEXT;

-- 2. Funções auxiliares de identidade e papel
CREATE OR REPLACE FUNCTION public.current_user_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT uid
  FROM public.users
  WHERE auth.uid() IS NOT NULL
    AND (
      uid = auth.uid()::text
      OR lower(trim(email)) = lower(trim(COALESCE(auth.jwt() ->> 'email', '')))
    )
  ORDER BY (uid = auth.uid()::text) DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_coordenador()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users
      WHERE role = 'coordenador'
        AND status = 'aprovado'
        AND (
          uid = auth.uid()::text
          OR lower(trim(email)) = lower(trim(COALESCE(auth.jwt() ->> 'email', '')))
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_equipe_aprovada()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users
      WHERE role IN ('coordenador', 'tecnico')
        AND status = 'aprovado'
        AND (
          uid = auth.uid()::text
          OR lower(trim(email)) = lower(trim(COALESCE(auth.jwt() ->> 'email', '')))
        )
    );
$$;

-- 3. RLS estrita em public.aulas (remove OR auth.uid() IS NOT NULL)
DO $$
BEGIN
  IF to_regclass('public.aulas') IS NOT NULL THEN
    DROP POLICY IF EXISTS "aulas_insert_authenticated" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_insert_equipe" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_update_authenticated" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_update_coord_or_author" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_delete_coord_or_author" ON public.aulas;

    CREATE POLICY "aulas_insert_equipe"
      ON public.aulas FOR INSERT
      TO authenticated
      WITH CHECK (public.is_equipe_aprovada());

    CREATE POLICY "aulas_update_coord_or_author"
      ON public.aulas FOR UPDATE
      TO authenticated
      USING (
        public.is_coordenador()
        OR (public.is_equipe_aprovada() AND proposto_por_uid = public.current_user_uid() AND status = 'pendente')
      )
      WITH CHECK (
        public.is_coordenador()
        OR (public.is_equipe_aprovada() AND proposto_por_uid = public.current_user_uid() AND status = 'pendente')
      );

    CREATE POLICY "aulas_delete_coord_or_author"
      ON public.aulas FOR DELETE
      TO authenticated
      USING (
        public.is_coordenador()
        OR (public.is_equipe_aprovada() AND proposto_por_uid = public.current_user_uid() AND status = 'pendente')
      );
  END IF;
END $$;

-- 4. Ocultar colunas de professor/proponente para anon no nível de coluna
DO $$
DECLARE
  v_col TEXT;
BEGIN
  FOREACH v_col IN ARRAY ARRAY['professor_nome', 'professor_id', 'professor_revisao', 'proposto_por_uid', 'proposto_por_nome']
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'aulas' AND column_name = v_col
    ) THEN
      EXECUTE format('REVOKE SELECT (%I) ON public.aulas FROM anon', v_col);
    END IF;
  END LOOP;
END $$;

-- 5. Ocupação: ocultar professor_nome quando auth.uid() IS NULL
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
    AND (l.ativo = FALSE OR (l.ativo_ate IS NOT NULL AND p_inicio::date > l.ativo_ate))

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

-- 6. CHECK condicional de notificacoes.tipo (se existir em algum ambiente)
DO $$
DECLARE
  v_cname TEXT;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.notificacoes'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%tipo%'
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

-- 7. Trigger de aulas: respeita supressão em lote e envia aprovacao_proposta só para proponente/técnicos
CREATE OR REPLACE FUNCTION public.trg_notificar_aulas()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tipo TEXT;
  v_titulo TEXT;
  v_corpo TEXT;
  v_mudancas TEXT[] := '{}';
  v_detalhes JSONB := '{}'::jsonb;
  v_dest_uid TEXT;
  v_uids TEXT[] := '{}';
  v_aula_ref TEXT;
  v_data_fmt TEXT;
  v_dedupe_base TEXT;
  v_incluir_coords BOOLEAN := TRUE;
BEGIN
  IF current_setting('cronolab.suprimir_notif_trigger', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'aprovada' THEN
      RETURN NEW;
    END IF;
    v_aula_ref := NEW.id::text;
    v_data_fmt := to_char(NEW.data_inicio AT TIME ZONE 'America/Maceio', 'DD/MM');
    v_tipo := 'aula_adicionada';
    v_titulo := '📅 Nova aula agendada';
    v_corpo := format('%s (%s, %s) em %s%s.',
      NEW.assunto, v_data_fmt, COALESCE(NEW.horario_slot, ''),
      NEW.laboratorio,
      CASE WHEN NEW.professor_nome IS NOT NULL AND NEW.professor_nome <> '' THEN ' · Prof. ' || NEW.professor_nome ELSE '' END);
    v_dedupe_base := format('ins:%s:%s', NEW.id, extract(epoch FROM NEW.created_at)::bigint);

  ELSIF TG_OP = 'UPDATE' THEN
    v_aula_ref := NEW.id::text;
    v_data_fmt := to_char(NEW.data_inicio AT TIME ZONE 'America/Maceio', 'DD/MM');

    IF OLD.status = 'pendente' AND NEW.status IN ('aprovada', 'rejeitada') THEN
      v_tipo := 'aprovacao_proposta';
      v_titulo := CASE WHEN NEW.status = 'aprovada' THEN '✅ Proposta aprovada' ELSE '❌ Proposta rejeitada' END;
      v_corpo := format('"%s" (%s em %s) foi %s.', NEW.assunto, v_data_fmt, NEW.laboratorio, NEW.status);
      v_dedupe_base := format('aprov:%s:%s:%s', NEW.id, NEW.status, extract(epoch FROM NOW())::bigint);
      v_incluir_coords := FALSE;
    ELSE
      IF OLD.laboratorio IS DISTINCT FROM NEW.laboratorio THEN
        v_mudancas := array_append(v_mudancas, format('Laboratório %s → %s', OLD.laboratorio, NEW.laboratorio));
      END IF;
      IF OLD.horario_slot IS DISTINCT FROM NEW.horario_slot OR OLD.data_inicio IS DISTINCT FROM NEW.data_inicio THEN
        v_mudancas := array_append(v_mudancas, format('Horário %s → %s',
          to_char(OLD.data_inicio AT TIME ZONE 'America/Maceio', 'DD/MM') || ' ' || COALESCE(OLD.horario_slot, ''),
          v_data_fmt || ' ' || COALESCE(NEW.horario_slot, '')));
      END IF;
      IF OLD.professor_nome IS DISTINCT FROM NEW.professor_nome THEN
        v_mudancas := array_append(v_mudancas, format('Professor %s → %s', COALESCE(OLD.professor_nome, '—'), COALESCE(NEW.professor_nome, '—')));
      END IF;
      IF OLD.assunto IS DISTINCT FROM NEW.assunto THEN
        v_mudancas := array_append(v_mudancas, format('Assunto "%s" → "%s"', OLD.assunto, NEW.assunto));
      END IF;

      IF array_length(v_mudancas, 1) IS NULL THEN
        RETURN NEW;
      END IF;

      v_tipo := 'aula_editada';
      v_titulo := '✏️ Aula alterada';
      v_corpo := format('%s (%s) mudou: %s.', NEW.assunto, v_data_fmt, array_to_string(v_mudancas, ' · '));
      v_detalhes := jsonb_build_object('mudancas', v_mudancas);
      v_dedupe_base := format('upd:%s:%s', NEW.id, md5(v_corpo || extract(epoch FROM COALESCE(NEW.updated_at, NOW()))::text));
    END IF;

  ELSIF TG_OP = 'DELETE' THEN
    v_aula_ref := OLD.id::text;
    v_data_fmt := to_char(OLD.data_inicio AT TIME ZONE 'America/Maceio', 'DD/MM');
    v_tipo := 'aula_excluida';
    v_titulo := '🗑️ Aula removida';
    v_corpo := format('%s (%s, %s, %s) foi removida.', OLD.assunto, v_data_fmt, COALESCE(OLD.horario_slot, ''), OLD.laboratorio);
    v_dedupe_base := format('del:%s', OLD.id);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.proposto_por_uid IS NOT NULL THEN
      v_uids := array_append(v_uids, OLD.proposto_por_uid);
    END IF;
  ELSE
    IF NEW.proposto_por_uid IS NOT NULL THEN
      v_uids := array_append(v_uids, NEW.proposto_por_uid);
    END IF;
    IF to_regclass('public.aula_tecnicos') IS NOT NULL THEN
      FOR v_dest_uid IN SELECT tecnico_uid FROM public.aula_tecnicos WHERE aula_id = NEW.id LOOP
        v_uids := array_append(v_uids, v_dest_uid);
      END LOOP;
    END IF;
  END IF;

  IF v_incluir_coords THEN
    FOR v_dest_uid IN
      SELECT uid FROM public.users WHERE role = 'coordenador' AND status = 'aprovado'
    LOOP
      v_uids := array_append(v_uids, v_dest_uid);
    END LOOP;
  END IF;

  FOR v_dest_uid IN SELECT DISTINCT u FROM unnest(v_uids) AS u WHERE u IS NOT NULL LOOP
    PERFORM public._inserir_notificacao_segura(
      v_dest_uid, v_tipo, v_titulo, v_corpo, v_aula_ref, NULL, v_detalhes,
      v_dedupe_base || ':' || v_dest_uid, 'normal'
    );
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- 8. desativar_laboratorio: suprime spam do trigger, suporta ativo_ate e eventos
CREATE OR REPLACE FUNCTION public.desativar_laboratorio(
  p_lab_id INT,
  p_motivo TEXT,
  p_a_partir_de TIMESTAMPTZ DEFAULT now(),
  p_acoes JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lab public.laboratorios;
  v_aula RECORD;
  v_ev RECORD;
  v_acao JSONB;
  v_acao_tipo TEXT;
  v_dest_id INT;
  v_dest public.laboratorios;
  v_conflito TEXT;
  v_remanejadas INT := 0;
  v_canceladas INT := 0;
  v_eventos_cancelados INT := 0;
  v_dest_uid TEXT;
  v_uids_notificar TEXT[] := '{}';
  v_data_efetiva DATE := (p_a_partir_de AT TIME ZONE 'America/Maceio')::date;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas coordenadores podem desativar laboratórios.';
  END IF;

  SELECT * INTO v_lab FROM public.laboratorios WHERE id = p_lab_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laboratório não encontrado.';
  END IF;

  IF NOT v_lab.ativo THEN
    RETURN jsonb_build_object('status', 'ja_inativo', 'remanejadas', 0, 'canceladas', 0);
  END IF;

  -- Suprime notificações individuais por linha (enviamos apenas o resumo consolidado)
  PERFORM set_config('cronolab.suprimir_notif_trigger', 'on', true);

  FOR v_aula IN
    SELECT a.*
    FROM public.aulas a
    WHERE (a.laboratorio_id = p_lab_id OR lower(trim(a.laboratorio)) = lower(trim(v_lab.name)))
      AND a.data_inicio >= p_a_partir_de
      AND a.status IN ('aprovada', 'pendente')
    ORDER BY a.data_inicio ASC
  LOOP
    SELECT elem INTO v_acao
    FROM jsonb_array_elements(COALESCE(p_acoes, '[]'::jsonb)) elem
    WHERE (elem->>'id')::uuid = v_aula.id
    LIMIT 1;

    IF v_acao IS NULL THEN
      RAISE EXCEPTION 'A aula "%" (%) está sem decisão de remanejamento ou cancelamento.', v_aula.assunto, to_char(v_aula.data_inicio, 'DD/MM/YYYY HH24:MI');
    END IF;

    v_acao_tipo := v_acao->>'acao';

    IF v_acao_tipo = 'remanejar' THEN
      v_dest_id := (v_acao->>'destino_id')::int;
      SELECT * INTO v_dest FROM public.laboratorios WHERE id = v_dest_id AND ativo = TRUE;
      IF NOT FOUND OR v_dest.id = p_lab_id THEN
        RAISE EXCEPTION 'Laboratório de destino inválido ou inativo para a aula "%".', v_aula.assunto;
      END IF;

      SELECT o.titulo INTO v_conflito
      FROM public.laboratorio_ocupado(
        v_dest.name,
        v_aula.data_inicio,
        GREATEST(COALESCE(v_aula.data_fim, v_aula.data_inicio + interval '1 minute'), v_aula.data_inicio),
        v_aula.id
      ) o
      WHERE o.bloqueia = TRUE
      LIMIT 1;

      IF v_conflito IS NOT NULL THEN
        RAISE EXCEPTION 'Conflito no destino "%" para a aula "%": ocupado por "%".', v_dest.name, v_aula.assunto, v_conflito;
      END IF;

      UPDATE public.aulas
      SET laboratorio = v_dest.name,
          laboratorio_id = v_dest.id,
          updated_at = NOW()
      WHERE id = v_aula.id;

      v_remanejadas := v_remanejadas + 1;
    ELSIF v_acao_tipo = 'cancelar' THEN
      UPDATE public.aulas
      SET status = 'rejeitada',
          observacoes = COALESCE(observacoes || E'\n', '') || '[Cancelada por desativação de laboratório: ' || COALESCE(NULLIF(trim(p_motivo), ''), 'Sem motivo') || ']',
          updated_at = NOW()
      WHERE id = v_aula.id;

      v_canceladas := v_canceladas + 1;
    ELSE
      RAISE EXCEPTION 'Ação desconhecida "%" para a aula "%".', v_acao_tipo, v_aula.assunto;
    END IF;

    IF v_aula.proposto_por_uid IS NOT NULL THEN
      v_uids_notificar := array_append(v_uids_notificar, v_aula.proposto_por_uid);
    END IF;

    IF to_regclass('public.aula_tecnicos') IS NOT NULL THEN
      FOR v_dest_uid IN
        SELECT tecnico_uid FROM public.aula_tecnicos WHERE aula_id = v_aula.id
      LOOP
        v_uids_notificar := array_append(v_uids_notificar, v_dest_uid);
      END LOOP;
    END IF;
  END LOOP;

  -- Tratar eventos futuros opcionais (se houver decisão 'cancelar')
  FOR v_ev IN
    SELECT e.id
    FROM public.eventos_manutencao e
    WHERE e.data_fim >= p_a_partir_de
      AND e.status <> 'cancelado'
      AND (
        lower(trim(COALESCE(e.laboratorio, ''))) = lower(trim(v_lab.name))
        OR EXISTS (
          SELECT 1 FROM public.evento_laboratorios el
          WHERE el.evento_id = e.id AND lower(trim(el.laboratorio)) = lower(trim(v_lab.name))
        )
      )
  LOOP
    SELECT elem INTO v_acao
    FROM jsonb_array_elements(COALESCE(p_acoes, '[]'::jsonb)) elem
    WHERE (elem->>'id')::uuid = v_ev.id
    LIMIT 1;

    IF v_acao IS NOT NULL AND (v_acao->>'acao') = 'cancelar' THEN
      UPDATE public.eventos_manutencao
      SET status = 'cancelado', updated_at = NOW()
      WHERE id = v_ev.id;
      v_eventos_cancelados := v_eventos_cancelados + 1;
    END IF;
  END LOOP;

  -- Se data efetiva for futura, agenda via ativo_ate; se hoje ou passada, desativa imediatamente
  IF v_data_efetiva > (NOW() AT TIME ZONE 'America/Maceio')::date THEN
    UPDATE public.laboratorios
    SET ativo_ate = (v_data_efetiva - INTERVAL '1 day')::date,
        motivo = NULLIF(trim(COALESCE(p_motivo, '')), ''),
        updated_at = NOW()
    WHERE id = p_lab_id;
  ELSE
    UPDATE public.laboratorios
    SET ativo = FALSE,
        ativo_ate = NULL,
        desativado_em = NOW(),
        desativado_por = public.current_user_uid(),
        motivo = NULLIF(trim(COALESCE(p_motivo, '')), ''),
        updated_at = NOW()
    WHERE id = p_lab_id;
  END IF;

  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('laboratorio_desativado', 'laboratorios', jsonb_build_object(
      'id', p_lab_id,
      'name', v_lab.name,
      'motivo', p_motivo,
      'a_partir_de', v_data_efetiva,
      'remanejadas', v_remanejadas,
      'canceladas', v_canceladas,
      'eventos_cancelados', v_eventos_cancelados,
      'por', public.current_user_uid()
    ));
  END IF;

  IF to_regclass('public.notificacoes') IS NOT NULL AND array_length(v_uids_notificar, 1) > 0 THEN
    FOR v_dest_uid IN
      SELECT DISTINCT u FROM unnest(v_uids_notificar) AS u WHERE u IS NOT NULL AND u <> COALESCE(public.current_user_uid(), '')
    LOOP
      INSERT INTO public.notificacoes (destinatario_uid, tipo, titulo, corpo, prioridade)
      VALUES (
        v_dest_uid,
        'laboratorio_desativado',
        format('Laboratório %s desativado', v_lab.name),
        format('%s foi desativado (%s). %s aula(s) remanejada(s), %s cancelada(s).',
          v_lab.name, COALESCE(NULLIF(trim(p_motivo), ''), 'sem motivo informado'), v_remanejadas, v_canceladas),
        'urgente'
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'status', 'desativado',
    'remanejadas', v_remanejadas,
    'canceladas', v_canceladas,
    'eventos_cancelados', v_eventos_cancelados
  );
END;
$$;

-- 9. mesclar_professores: exigir destino ativo = TRUE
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

  SELECT * INTO v_dest FROM public.professores WHERE id = p_destino_id AND ativo = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Professor de destino não encontrado ou inativo.';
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
      'origem_id', p_origem_id, 'destino_id', p_destino_id, 'por', public.current_user_uid()
    ));
  END IF;
END;
$$;
