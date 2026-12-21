-- Sprint 17 (Q44): Lembrete de véspera (17:00 Maceió) e resumo matinal (07:00 Maceió)

-- 1) Lembrete de véspera às 17:00 (aulas aprovadas de amanhã)
CREATE OR REPLACE FUNCTION public.enviar_lembretes_vespera_17h()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amanha DATE := ((NOW() AT TIME ZONE 'America/Maceio')::date + 1);
  v_aula RECORD;
  v_dest TEXT;
  v_hora TEXT;
  v_enviados INTEGER := 0;
BEGIN
  FOR v_aula IN
    SELECT id, assunto, laboratorio, horario_slot, data_inicio, proposto_por_uid
    FROM public.aulas
    WHERE status = 'aprovada'
      AND (data_inicio AT TIME ZONE 'America/Maceio')::date = v_amanha
  LOOP
    v_hora := to_char(v_aula.data_inicio AT TIME ZONE 'America/Maceio', 'HH24:MI');

    FOR v_dest IN
      SELECT DISTINCT u
      FROM (
        SELECT tecnico_uid AS u FROM public.aula_tecnicos WHERE aula_id = v_aula.id
        UNION ALL
        SELECT v_aula.proposto_por_uid
      ) t
      WHERE u IS NOT NULL AND u <> ''
    LOOP
      PERFORM public._inserir_notificacao_segura(
        v_dest,
        'lembrete_aula',
        '📋 Aula amanhã — preparo de bancada',
        format('%s amanhã às %s em %s (%s).', COALESCE(v_aula.assunto, 'Aula'), v_hora, COALESCE(v_aula.laboratorio, 'Lab'), COALESCE(v_aula.horario_slot, '')),
        v_aula.id::text,
        NULL,
        jsonb_build_object('laboratorio', v_aula.laboratorio, 'data_inicio', v_aula.data_inicio),
        format('vespera:%s:%s:%s', v_amanha, v_aula.id, v_dest),
        'normal'
      );
      v_enviados := v_enviados + 1;
    END LOOP;
  END LOOP;

  RETURN v_enviados;
END;
$$;

-- 2) Resumo do dia às 07:00 (1 notificação consolidada por técnico designado)
CREATE OR REPLACE FUNCTION public.enviar_resumo_dia_07h()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hoje DATE := (NOW() AT TIME ZONE 'America/Maceio')::date;
  v_rec RECORD;
  v_enviados INTEGER := 0;
BEGIN
  FOR v_rec IN
    SELECT
      at.tecnico_uid AS dest_uid,
      COUNT(*)::integer AS qtd,
      MIN(to_char(a.data_inicio AT TIME ZONE 'America/Maceio', 'HH24:MI')) AS primeira_hora
    FROM public.aula_tecnicos at
    JOIN public.aulas a ON a.id = at.aula_id
    WHERE a.status = 'aprovada'
      AND (a.data_inicio AT TIME ZONE 'America/Maceio')::date = v_hoje
    GROUP BY at.tecnico_uid
  LOOP
    PERFORM public._inserir_notificacao_segura(
      v_rec.dest_uid,
      'lembrete_aula',
      format('☀️ Bom dia! Você tem %s aula(s) hoje', v_rec.qtd),
      format('Primeira aula às %s. Confira seu checklist em Meu Dia.', v_rec.primeira_hora),
      NULL,
      NULL,
      jsonb_build_object('data', v_hoje, 'qtd', v_rec.qtd),
      format('resumo07:%s:%s', v_hoje, v_rec.dest_uid),
      'normal'
    );
    v_enviados := v_enviados + 1;
  END LOOP;

  RETURN v_enviados;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enviar_lembretes_vespera_17h() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enviar_resumo_dia_07h() FROM PUBLIC, anon, authenticated;

-- 3) Agendamento no pg_cron (UTC-3 -> 17:00 = 20:00 UTC, 07:00 = 10:00 UTC)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN ('lembrete-vespera-17h', 'resumo-dia-07h');

    PERFORM cron.schedule(
      'lembrete-vespera-17h',
      '0 20 * * *',
      $cron$SELECT public.enviar_lembretes_vespera_17h();$cron$
    );

    PERFORM cron.schedule(
      'resumo-dia-07h',
      '0 10 * * *',
      $cron$SELECT public.enviar_resumo_dia_07h();$cron$
    );
  END IF;
END $$;
