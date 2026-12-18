-- ==============================================================================
-- CronoLab Fase 7: Notificações Ampliadas (Triggers, Antes->Depois, Deduplicação)
-- Regras aplicadas: R8, R9
-- ==============================================================================

-- 1. Novas colunas em public.notificacoes (anti-duplicidade e detalhes)
ALTER TABLE public.notificacoes
  ADD COLUMN IF NOT EXISTS detalhes JSONB,
  ADD COLUMN IF NOT EXISTS lote_id UUID,
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT,
  ADD COLUMN IF NOT EXISTS prioridade TEXT NOT NULL DEFAULT 'normal';

CREATE UNIQUE INDEX IF NOT EXISTS uq_notificacoes_dedupe_key
  ON public.notificacoes (dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- 2. Tabela de preferências por usuário
CREATE TABLE IF NOT EXISTS public.preferencias_notificacao (
  user_uid            TEXT PRIMARY KEY REFERENCES public.users(uid) ON DELETE CASCADE,
  receber_in_app      BOOLEAN NOT NULL DEFAULT TRUE,
  receber_push        BOOLEAN NOT NULL DEFAULT TRUE,
  receber_telegram    BOOLEAN NOT NULL DEFAULT TRUE,
  receber_email       BOOLEAN NOT NULL DEFAULT TRUE,
  silencio_inicio     TIME,
  silencio_fim        TIME,
  tipos_desabilitados TEXT[] NOT NULL DEFAULT '{}',
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.preferencias_notificacao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "preferencias_notif_owner" ON public.preferencias_notificacao;
CREATE POLICY "preferencias_notif_owner"
  ON public.preferencias_notificacao FOR ALL
  TO authenticated
  USING (auth.uid()::text = user_uid)
  WITH CHECK (auth.uid()::text = user_uid);

-- 3. Helper interno para inserir notificação respeitando preferências e dedupe_key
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
BEGIN
  IF p_dest_uid IS NULL OR p_dest_uid = auth.uid()::text THEN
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

-- 4. Trigger em public.aulas (INSERT / UPDATE / DELETE)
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
BEGIN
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

  -- Coletar destinatários: proponente, técnicos designados e coordenadores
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

  FOR v_dest_uid IN
    SELECT uid FROM public.users WHERE role = 'coordenador' AND status = 'aprovado'
  LOOP
    v_uids := array_append(v_uids, v_dest_uid);
  END LOOP;

  FOR v_dest_uid IN SELECT DISTINCT u FROM unnest(v_uids) AS u WHERE u IS NOT NULL LOOP
    PERFORM public._inserir_notificacao_segura(
      v_dest_uid, v_tipo, v_titulo, v_corpo, v_aula_ref, NULL, v_detalhes,
      v_dedupe_base || ':' || v_dest_uid, 'normal'
    );
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_cronolab_notificar_aulas ON public.aulas;
CREATE TRIGGER trg_cronolab_notificar_aulas
  AFTER INSERT OR UPDATE OR DELETE ON public.aulas
  FOR EACH ROW EXECUTE FUNCTION public.trg_notificar_aulas();

-- 5. Trigger em public.eventos_manutencao
CREATE OR REPLACE FUNCTION public.trg_notificar_eventos()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_titulo TEXT;
  v_corpo TEXT;
  v_dest_uid TEXT;
  v_ev_id TEXT;
  v_dedupe_base TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_ev_id := OLD.id::text;
    v_titulo := '📢 Evento removido';
    v_corpo := format('%s (%s) foi removido.', OLD.titulo, COALESCE(OLD.laboratorio, 'Todos'));
    v_dedupe_base := format('ev_del:%s', OLD.id);
  ELSE
    v_ev_id := NEW.id::text;
    v_titulo := CASE WHEN TG_OP = 'INSERT' THEN '🛠️ Novo bloqueio / evento' ELSE '🛠️ Evento atualizado' END;
    v_corpo := format('%s (%s · %s até %s).',
      NEW.titulo,
      COALESCE(NEW.laboratorio, 'Todos'),
      to_char(NEW.data_inicio AT TIME ZONE 'America/Maceio', 'DD/MM'),
      to_char(NEW.data_fim AT TIME ZONE 'America/Maceio', 'DD/MM'));
    v_dedupe_base := format('ev_%s:%s:%s', TG_OP, NEW.id, extract(epoch FROM COALESCE(NEW.updated_at, NOW()))::bigint);
  END IF;

  FOR v_dest_uid IN
    SELECT uid FROM public.users WHERE role IN ('coordenador', 'tecnico') AND status = 'aprovado'
  LOOP
    PERFORM public._inserir_notificacao_segura(
      v_dest_uid, 'evento_manutencao', v_titulo, v_corpo, NULL, v_ev_id, NULL,
      v_dedupe_base || ':' || v_dest_uid, 'normal'
    );
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_cronolab_notificar_eventos ON public.eventos_manutencao;
CREATE TRIGGER trg_cronolab_notificar_eventos
  AFTER INSERT OR UPDATE OR DELETE ON public.eventos_manutencao
  FOR EACH ROW EXECUTE FUNCTION public.trg_notificar_eventos();
