-- ==============================================================================
-- CronoLab: Lembretes automáticos de aula (1h antes) via pg_cron
-- ==============================================================================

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
    SELECT id, assunto, laboratorio, horario_slot, data_inicio, proposto_por_uid, tecnicos
    FROM public.aulas
    WHERE status = 'aprovada'
      AND data_inicio BETWEEN NOW() + INTERVAL '55 minutes' AND NOW() + INTERVAL '70 minutes'
  LOOP
    v_hora_fmt := to_char(v_aula.data_inicio AT TIME ZONE 'America/Maceio', 'HH24:MI');

    FOR v_dest_uid IN
      SELECT DISTINCT u
      FROM unnest(
        array_append(COALESCE(v_aula.tecnicos, '{}'::text[]), v_aula.proposto_por_uid)
      ) AS u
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
        'normal'
      );
      v_enviados := v_enviados + 1;
    END LOOP;
  END LOOP;

  RETURN v_enviados;
END;
$$;

-- Agendar no pg_cron se a extensão estiver habilitada no projeto
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'cronolab-lembretes-aulas';

    PERFORM cron.schedule(
      'cronolab-lembretes-aulas',
      '*/10 * * * *',
      $cron$SELECT public.enviar_lembretes_aulas_proximas();$cron$
    );
  END IF;
END $$;
