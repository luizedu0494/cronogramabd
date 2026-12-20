-- ==============================================================================
-- CronoLab: Desacoplar receber_in_app do despacho de Push e alinhar RLS com current_user_uid()
-- ==============================================================================

-- 1. Atualizar _inserir_notificacao_segura:
--    Só bloqueia a inserção se o tipo estiver desabilitado OU se TODOS os canais
--    (in_app, push, email) estiverem desativados (exceto urgente / laboratorio_desativado).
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

  SELECT (
    p_tipo = ANY(COALESCE(tipos_desabilitados, '{}'))
    OR (
      NOT COALESCE(receber_in_app, TRUE)
      AND NOT COALESCE(receber_push, TRUE)
      AND NOT COALESCE(receber_email, TRUE)
    )
  )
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

-- 2. Alinhar RLS de preferências e tokens com public.current_user_uid() (suporta UID legado e auth.uid())
DROP POLICY IF EXISTS "preferencias_notif_owner" ON public.preferencias_notificacao;
CREATE POLICY "preferencias_notif_owner"
  ON public.preferencias_notificacao FOR ALL
  TO authenticated
  USING (user_uid = public.current_user_uid())
  WITH CHECK (user_uid = public.current_user_uid());

DROP POLICY IF EXISTS "Usuários gerenciam suas próprias inscrições de Web Push" ON public.push_subscriptions;
CREATE POLICY "Usuários gerenciam suas próprias inscrições de Web Push"
  ON public.push_subscriptions FOR ALL
  TO authenticated
  USING (user_uid = public.current_user_uid())
  WITH CHECK (user_uid = public.current_user_uid());

DROP POLICY IF EXISTS "Usuários gerenciam seus próprios tokens de Expo Push" ON public.push_tokens_mobile;
CREATE POLICY "Usuários gerenciam seus próprios tokens de Expo Push"
  ON public.push_tokens_mobile FOR ALL
  TO authenticated
  USING (user_uid = public.current_user_uid())
  WITH CHECK (user_uid = public.current_user_uid());

DROP POLICY IF EXISTS "Usuários podem ver apenas suas próprias notificações" ON public.notificacoes;
CREATE POLICY "Usuários podem ver apenas suas próprias notificações"
  ON public.notificacoes FOR SELECT
  TO authenticated
  USING (destinatario_uid = public.current_user_uid());

DROP POLICY IF EXISTS "Usuários podem atualizar o status de leitura de suas notificações" ON public.notificacoes;
CREATE POLICY "Usuários podem atualizar o status de leitura de suas notificações"
  ON public.notificacoes FOR UPDATE
  TO authenticated
  USING (destinatario_uid = public.current_user_uid())
  WITH CHECK (destinatario_uid = public.current_user_uid());
