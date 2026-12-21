import React, { useEffect, useState } from 'react';
import { Paper, Typography, Stack, Chip } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { supabase } from '../supabaseConfig';

export default function PainelAtencaoCoord() {
  const navigate = useNavigate();
  const [indicadores, setIndicadores] = useState({
    pendentes48h: 0,
    semPreparo7d: 0,
    semTecnico7d: 0,
    semCiencia24h: 0,
    conflitos: 0,
    reportes: 0,
  });

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      try {
        const limite48h = dayjs().subtract(48, 'hour').toISOString();
        const limite24h = dayjs().subtract(24, 'hour').toISOString();
        const agoraIso = dayjs().toISOString();
        const em7DiasIso = dayjs().add(7, 'day').endOf('day').toISOString();

        const [
          { count: cPend },
          { count: cPrep },
          { data: aprovadas7d },
          { data: pendentesAll },
          { count: cReportes },
        ] = await Promise.all([
          supabase
            .from('aulas')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'pendente')
            .lt('created_at', limite48h),
          supabase
            .from('aulas')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'aprovada')
            .eq('preparado', false)
            .gte('data_inicio', agoraIso)
            .lte('data_inicio', em7DiasIso),
          supabase
            .from('aulas')
            .select('id, laboratorio, data_inicio, horario_slot, aula_tecnicos(tecnico_uid, ciente_em, created_at)')
            .eq('status', 'aprovada')
            .gte('data_inicio', agoraIso)
            .lte('data_inicio', em7DiasIso),
          supabase
            .from('aulas')
            .select('id, laboratorio, data_inicio, horario_slot')
            .eq('status', 'pendente')
            .gte('data_inicio', agoraIso),
          supabase
            .from('reportes_aula')
            .select('id', { count: 'exact', head: true })
            .eq('resolvido', false),
        ]);

        const lista7d = aprovadas7d || [];
        let semTecnico = 0;
        let semCiencia = 0;
        const chavesAprovadas = new Set();

        lista7d.forEach((a) => {
          const dtKey = a.data_inicio ? dayjs(a.data_inicio).format('YYYY-MM-DD') : '';
          chavesAprovadas.add(`${a.laboratorio}|${dtKey}|${a.horario_slot || ''}`);
          const tecs = Array.isArray(a.aula_tecnicos) ? a.aula_tecnicos : [];
          if (tecs.length === 0) semTecnico += 1;
          tecs.forEach((t) => {
            if (!t.ciente_em && (!t.created_at || t.created_at < limite24h)) {
              semCiencia += 1;
            }
          });
        });

        let conflitosCount = 0;
        (pendentesAll || []).forEach((p) => {
          const dtKey = p.data_inicio ? dayjs(p.data_inicio).format('YYYY-MM-DD') : '';
          if (chavesAprovadas.has(`${p.laboratorio}|${dtKey}|${p.horario_slot || ''}`)) {
            conflitosCount += 1;
          }
        });

        if (ativo) {
          setIndicadores({
            pendentes48h: cPend || 0,
            semPreparo7d: cPrep || 0,
            semTecnico7d: semTecnico,
            semCiencia24h: semCiencia,
            conflitos: conflitosCount,
            reportes: cReportes || 0,
          });
        }
      } catch {
        // Ignora se alguma coluna ainda não estiver aplicada
      }
    };
    carregar();
    return () => {
      ativo = false;
    };
  }, []);

  const total =
    indicadores.pendentes48h +
    indicadores.semPreparo7d +
    indicadores.semTecnico7d +
    indicadores.semCiencia24h +
    indicadores.conflitos +
    indicadores.reportes;

  if (total === 0) return null;

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2, borderColor: 'warning.main' }}>
      <Stack direction="row" spacing={1.2} alignItems="center" flexWrap="wrap" useFlexGap>
        <WarningAmberIcon color="warning" />
        <Typography variant="subtitle2" fontWeight={700}>
          Precisa de atenção:
        </Typography>
        {indicadores.pendentes48h > 0 && (
          <Chip
            size="small"
            color="error"
            label={`${indicadores.pendentes48h} pendente(s) +48h`}
            onClick={() => navigate('/gerenciar-aprovacoes')}
          />
        )}
        {indicadores.conflitos > 0 && (
          <Chip
            size="small"
            color="error"
            variant="outlined"
            label={`${indicadores.conflitos} conflito(s) em propostas`}
            onClick={() => navigate('/gerenciar-aprovacoes')}
          />
        )}
        {indicadores.semTecnico7d > 0 && (
          <Chip
            size="small"
            color="warning"
            label={`${indicadores.semTecnico7d} aula(s) sem técnico (7d)`}
            onClick={() => navigate('/calendario')}
          />
        )}
        {indicadores.semCiencia24h > 0 && (
          <Chip
            size="small"
            color="warning"
            variant="outlined"
            label={`${indicadores.semCiencia24h} sem ciência +24h`}
            onClick={() => navigate('/meu-dia')}
          />
        )}
        {indicadores.semPreparo7d > 0 && (
          <Chip
            size="small"
            color="info"
            variant="outlined"
            label={`${indicadores.semPreparo7d} sem preparo (7d)`}
            onClick={() => navigate('/meu-dia')}
          />
        )}
        {indicadores.reportes > 0 && (
          <Chip
            size="small"
            color="error"
            label={`${indicadores.reportes} reporte(s) de erro`}
            onClick={() => navigate('/calendario')}
          />
        )}
      </Stack>
    </Paper>
  );
}
