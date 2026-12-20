-- ==============================================================================
-- CronoLab: Corrigir origem de técnicos nos lembretes (aula_tecnicos) e agendar expurgo LGPD
-- ==============================================================================

-- 1. Corrigir enviar_lembretes_aulas_proximas() para ler public.aula_tecnicos
CREATE OR REPLACE FUNCTION public.enviar_lembretes_aulas_proximas()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aula RECORD;
  v_dest_uid TEXT;
  v_enviados INTEGER := 0;
  v_hora_fmt TEXT;
BEGIN
  FOR v_aula IN
    SELECT id, assunto, laboratorio, horario_slot, data_inicio, proposto_por_uid
    FROM public.aulas
    WHERE status = 'aprovada'
      AND data_inicio BETWEEN NOW() + INTERVAL '55 minutes' AND NOW() + INTERVAL '70 minutes'
  LOOP
    v_hora_fmt := to_char(v_aula.data_inicio AT TIME ZONE 'America/Maceio', 'HH24:MI');

    FOR v_dest_uid IN
      SELECT DISTINCT u
      FROM (
        SELECT tecnico_uid AS u FROM public.aula_tecnicos WHERE aula_id = v_aula.id
        UNION ALL
        SELECT v_aula.proposto_por_uid
      ) AS destinatarios
      WHERE u IS NOT NULL AND u <> ''
    LOOP
      PERFORM public._inserir_notificacao_segura(
        v_dest_uid,
        'lembrete_aula',
        '⏰ Aula começa em ~1 hora',
        format('%s às %s em %s (%s).', v_aula.assunto, v_hora_fmt, v_aula.laboratorio, COALESCE(v_aula.horario_slot, '')),
        v_aula.id::text,
        NULL,
        jsonb_build_object('laboratorio', v_aula.laboratorio, 'data_inicio', v_aula.data_inicio),
        format('lembrete:%s:%s', v_aula.id, v_dest_uid),
        'alta'
      );
      v_enviados := v_enviados + 1;
    END LOOP;
  END LOOP;

  RETURN v_enviados;
END;
$$;

-- 2. Agendar expurgo LGPD diário (06:00 UTC = 03:00 Maceió) se pg_cron estiver ativo
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'expurgo-lgpd';

    IF to_regprocedure('public.expurgar_dados_expirados_lgpd()') IS NOT NULL THEN
      PERFORM cron.schedule(
        'expurgo-lgpd',
        '0 6 * * *',
        $cron$SELECT public.expurgar_dados_expirados_lgpd();$cron$
      );
    END IF;
  END IF;
END $$;
