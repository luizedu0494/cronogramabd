-- Sprint 18 (Q55): Janela de 60s antes de notificar + cancelar notificação pendente ao desfazer aprovação

-- 1) Colunas de janela de envio em notificacoes
ALTER TABLE public.notificacoes ADD COLUMN IF NOT EXISTS enviar_em TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.notificacoes ADD COLUMN IF NOT EXISTS despachado BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.notificacoes ALTER COLUMN despachado SET DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_notificacoes_pendentes_envio
  ON public.notificacoes (enviar_em)
  WHERE despachado = FALSE;

-- 2) Remover sobrecarga antiga (9 args) e atualizar _inserir_notificacao_segura com atraso opcional
DROP FUNCTION IF EXISTS public._inserir_notificacao_segura(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public._inserir_notificacao_segura(
  p_dest_uid TEXT,
  p_tipo TEXT,
  p_titulo TEXT,
  p_corpo TEXT,
  p_aula_id TEXT DEFAULT NULL,
  p_evento_id TEXT DEFAULT NULL,
  p_detalhes JSONB DEFAULT NULL,
  p_dedupe_key TEXT DEFAULT NULL,
  p_prioridade TEXT DEFAULT 'normal',
  p_atraso_segundos INTEGER DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_desabilitado BOOLEAN := FALSE;
  v_actor_uid TEXT := public.current_user_uid();
  v_enviar_em TIMESTAMPTZ := NOW() + make_interval(secs => GREATEST(COALESCE(p_atraso_segundos, 0), 0));
BEGIN
  IF p_dest_uid IS NULL OR (v_actor_uid IS NOT NULL AND p_dest_uid = v_actor_uid) OR p_dest_uid = auth.uid()::text THEN
    RETURN;
  END IF;

  SELECT (p_tipo = ANY(COALESCE(tipos_desabilitados, '{}')))
    INTO v_desabilitado
  FROM public.preferencias_notificacao
  WHERE user_uid = p_dest_uid;

  IF COALESCE(v_desabilitado, FALSE) AND p_prioridade <> 'urgente' AND p_tipo <> 'laboratorio_desativado' THEN
    RETURN;
  END IF;

  INSERT INTO public.notificacoes (
    destinatario_uid, tipo, titulo, corpo, aula_id, evento_id, detalhes, dedupe_key, prioridade, enviar_em, despachado
  ) VALUES (
    p_dest_uid, p_tipo, p_titulo, p_corpo, p_aula_id, p_evento_id, p_detalhes, p_dedupe_key, p_prioridade,
    v_enviar_em,
    (COALESCE(p_atraso_segundos, 0) <= 0)
  )
  ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO UPDATE
    SET titulo     = EXCLUDED.titulo,
        corpo      = EXCLUDED.corpo,
        detalhes   = EXCLUDED.detalhes,
        prioridade = EXCLUDED.prioridade,
        enviar_em  = EXCLUDED.enviar_em
    WHERE public.notificacoes.despachado = FALSE;
END;
$$;

-- 3) Cancelar notificações ainda na janela de 60s (ex.: desfazer aprovação)
CREATE OR REPLACE FUNCTION public.cancelar_notificacao_pendente(p_aula_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_removidas INTEGER := 0;
BEGIN
  IF NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Apenas a coordenação pode cancelar notificações pendentes.';
  END IF;

  DELETE FROM public.notificacoes
  WHERE aula_id = p_aula_id::text
    AND despachado = FALSE
    AND enviar_em > NOW();

  GET DIAGNOSTICS v_removidas = ROW_COUNT;
  RETURN v_removidas;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cancelar_notificacao_pendente(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_notificacao_pendente(UUID) TO authenticated;

-- 4) Função chamada pelo pg_cron a cada minuto para marcar como despachado o que venceu
CREATE OR REPLACE FUNCTION public.processar_janela_notificacoes()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qtd INTEGER := 0;
BEGIN
  UPDATE public.notificacoes
  SET despachado = TRUE
  WHERE despachado = FALSE
    AND enviar_em <= NOW();

  GET DIAGNOSTICS v_qtd = ROW_COUNT;
  RETURN v_qtd;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.processar_janela_notificacoes() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'processar-janela-notificacoes';

    PERFORM cron.schedule(
      'processar-janela-notificacoes',
      '* * * * *',
      $cron$SELECT public.processar_janela_notificacoes();$cron$
    );
  END IF;
END $$;
