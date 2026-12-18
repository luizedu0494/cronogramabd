-- ==============================================================================
-- CronoLab Migration: Controles Técnicos LGPD (Anonimização DSAR & Expurgo)
-- Seguro para rodar mesmo que alguma tabela opcional ainda não exista no banco.
-- ==============================================================================

-- 1. Função de anonimização pós-exclusão / atendimento DSAR (Art. 18, IV/VI LGPD)
CREATE OR REPLACE FUNCTION public.anonimizar_usuario_lgpd(target_uid text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid()::text IS DISTINCT FROM target_uid AND NOT public.is_coordenador() THEN
    RAISE EXCEPTION 'Não autorizado a anonimizar este usuário.';
  END IF;

  IF to_regclass('public.aulas') IS NOT NULL THEN
    UPDATE public.aulas
    SET proposto_por_uid = NULL,
        proposto_por_nome = 'Usuário Removido'
    WHERE proposto_por_uid = target_uid;
  END IF;

  IF to_regclass('public.eventos_manutencao') IS NOT NULL THEN
    UPDATE public.eventos_manutencao
    SET criado_por_uid = NULL,
        criado_por_nome = 'Usuário Removido'
    WHERE criado_por_uid = target_uid;
  END IF;

  IF to_regclass('public.notificacoes') IS NOT NULL THEN
    DELETE FROM public.notificacoes WHERE destinatario_uid = target_uid;
  END IF;

  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    DELETE FROM public.push_subscriptions WHERE user_uid = target_uid;
  END IF;

  IF to_regclass('public.push_tokens_mobile') IS NOT NULL THEN
    DELETE FROM public.push_tokens_mobile WHERE user_uid = target_uid;
  END IF;

  IF to_regclass('public.telegram_vinculos_pendentes') IS NOT NULL THEN
    DELETE FROM public.telegram_vinculos_pendentes WHERE user_uid = target_uid;
  END IF;

  IF to_regclass('public.grupo_membros') IS NOT NULL THEN
    DELETE FROM public.grupo_membros WHERE user_uid = target_uid;
  END IF;

  IF to_regclass('public.users') IS NOT NULL THEN
    UPDATE public.users
    SET name = 'Usuário Removido',
        email = 'removed-' || target_uid || '@anon.local',
        photo_url = NULL,
        telegram_chat_id = NULL,
        status = 'removido',
        approval_pending = FALSE
    WHERE uid = target_uid;
  END IF;
END;
$$;

-- 2. Função de expurgo periódico conforme matriz de retenção (.lgpd/retention.md)
CREATE OR REPLACE FUNCTION public.expurgar_dados_expirados_lgpd()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notif_removidas int := 0;
  v_logs_removidos int := 0;
  v_vinculos_removidos int := 0;
BEGIN
  IF to_regclass('public.notificacoes') IS NOT NULL THEN
    DELETE FROM public.notificacoes
    WHERE lida = TRUE AND criada_em < NOW() - INTERVAL '90 days';
    GET DIAGNOSTICS v_notif_removidas = ROW_COUNT;
  END IF;

  IF to_regclass('public.logs') IS NOT NULL THEN
    DELETE FROM public.logs
    WHERE created_at < NOW() - INTERVAL '180 days';
    GET DIAGNOSTICS v_logs_removidos = ROW_COUNT;
  END IF;

  IF to_regclass('public.telegram_vinculos_pendentes') IS NOT NULL THEN
    DELETE FROM public.telegram_vinculos_pendentes
    WHERE created_at < NOW() - INTERVAL '24 hours';
    GET DIAGNOSTICS v_vinculos_removidos = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'notificacoes_removidas', v_notif_removidas,
    'logs_removidos', v_logs_removidos,
    'vinculos_telegram_removidos', v_vinculos_removidos,
    'executado_em', NOW()
  );
END;
$$;
