-- ==============================================================================
-- CronoLab Fase 4: Desativação Segura com Análise de Impacto e Transação Única
-- Regras aplicadas: R2, R5, R6, R7, R9, R10, R11
-- ==============================================================================

-- 1. Lista tudo que será afetado pela desativação (somente leitura)
CREATE OR REPLACE FUNCTION public.analisar_impacto_laboratorio(
  p_lab_id INT,
  p_a_partir_de TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
  origem TEXT,
  id UUID,
  titulo TEXT,
  status TEXT,
  data_inicio TIMESTAMPTZ,
  data_fim TIMESTAMPTZ,
  horario_slot TEXT,
  professor_nome TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    'aula'::TEXT,
    a.id,
    a.assunto,
    a.status,
    a.data_inicio,
    a.data_fim,
    a.horario_slot,
    a.professor_nome
  FROM public.aulas a
  JOIN public.laboratorios l ON l.id = p_lab_id
  WHERE (a.laboratorio_id = p_lab_id OR lower(trim(a.laboratorio)) = lower(trim(l.name)))
    AND a.data_inicio >= p_a_partir_de
    AND a.status IN ('aprovada', 'pendente')

  UNION ALL

  SELECT
    'evento'::TEXT,
    e.id,
    e.titulo,
    e.status,
    e.data_inicio,
    e.data_fim,
    e.horario_slot,
    NULL::TEXT
  FROM public.eventos_manutencao e
  JOIN public.laboratorios l ON l.id = p_lab_id
  WHERE e.data_fim >= p_a_partir_de
    AND e.status <> 'cancelado'
    AND (
      lower(trim(COALESCE(e.laboratorio, ''))) = lower(trim(l.name))
      OR EXISTS (
        SELECT 1 FROM public.evento_laboratorios el
        WHERE el.evento_id = e.id AND lower(trim(el.laboratorio)) = lower(trim(l.name))
      )
    )
  ORDER BY data_inicio ASC;
$$;

-- 2. Aplica a desativação em transação única (R5, R6, R7, R9, R10)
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
  v_acao JSONB;
  v_acao_tipo TEXT;
  v_dest_id INT;
  v_dest public.laboratorios;
  v_conflito TEXT;
  v_remanejadas INT := 0;
  v_canceladas INT := 0;
  v_dest_uid TEXT;
  v_uids_notificar TEXT[] := '{}';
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

  -- Processar cada aula futura impactada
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

      -- Revalidação obrigatória de conflito no destino (R6)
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

  -- Desativar o laboratório
  UPDATE public.laboratorios
  SET ativo = FALSE,
      desativado_em = NOW(),
      desativado_por = public.current_user_uid(),
      motivo = NULLIF(trim(COALESCE(p_motivo, '')), ''),
      updated_at = NOW()
  WHERE id = p_lab_id;

  -- Log de auditoria (R9)
  IF to_regclass('public.logs') IS NOT NULL THEN
    INSERT INTO public.logs (type, collection, payload)
    VALUES ('laboratorio_desativado', 'laboratorios', jsonb_build_object(
      'id', p_lab_id,
      'name', v_lab.name,
      'motivo', p_motivo,
      'remanejadas', v_remanejadas,
      'canceladas', v_canceladas,
      'por', auth.uid()::text
    ));
  END IF;

  -- Notificações resumidas para os envolvidos (R9)
  IF to_regclass('public.notificacoes') IS NOT NULL AND array_length(v_uids_notificar, 1) > 0 THEN
    FOR v_dest_uid IN
      SELECT DISTINCT u FROM unnest(v_uids_notificar) AS u WHERE u IS NOT NULL AND u <> auth.uid()::text
    LOOP
      INSERT INTO public.notificacoes (destinatario_uid, tipo, titulo, corpo)
      VALUES (
        v_dest_uid,
        'laboratorio_desativado',
        format('Laboratório %s desativado', v_lab.name),
        format('%s foi desativado (%s). %s aula(s) remanejada(s), %s cancelada(s).',
          v_lab.name, COALESCE(NULLIF(trim(p_motivo), ''), 'sem motivo informado'), v_remanejadas, v_canceladas)
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'status', 'desativado',
    'remanejadas', v_remanejadas,
    'canceladas', v_canceladas
  );
END;
$$;
