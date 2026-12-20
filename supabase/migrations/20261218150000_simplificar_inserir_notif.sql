-- ==============================================================================
-- CronoLab: Simplificar _inserir_notificacao_segura (filtrar apenas tipos_desabilitados)
-- Cada canal (sininho/in-app e Web/Expo Push) decide sua própria exibição/entrega.
-- ==============================================================================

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

  SELECT (p_tipo = ANY(COALESCE(tipos_desabilitados, '{}')))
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
