import React, { useEffect, useState } from 'react';
import { Paper, Typography, Stack, Chip } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { supabase } from '../supabaseConfig';

export default function PainelAtencaoCoord() {
  const navigate = useNavigate();
  const [pendentes48h, setPendentes48h] = useState(0);
  const [semPreparo7d, setSemPreparo7d] = useState(0);

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      try {
        const limite48h = dayjs().subtract(48, 'hour').toISOString();
        const agoraIso = dayjs().toISOString();
        const em7DiasIso = dayjs().add(7, 'day').endOf('day').toISOString();

        const [{ count: cPend }, { count: cPrep }] = await Promise.all([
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
        ]);

        if (ativo) {
          setPendentes48h(cPend || 0);
          setSemPreparo7d(cPrep || 0);
        }
      } catch {
        // Ignora se coluna preparado ainda não estiver aplicada
      }
    };
    carregar();
    return () => {
      ativo = false;
    };
  }, []);

  if (pendentes48h === 0 && semPreparo7d === 0) return null;

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2, borderColor: 'warning.main' }}>
      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
        <WarningAmberIcon color="warning" />
        <Typography variant="subtitle2" fontWeight={700}>
          Precisa de atenção:
        </Typography>
        {pendentes48h > 0 && (
          <Chip
            size="small"
            color="error"
            label={`${pendentes48h} proposta(s) pendente(s) há +48h`}
            onClick={() => navigate('/gerenciar-aprovacoes')}
          />
        )}
        {semPreparo7d > 0 && (
          <Chip
            size="small"
            color="warning"
            variant="outlined"
            label={`${semPreparo7d} aula(s) nos próximos 7 dias sem preparo marcado`}
            onClick={() => navigate('/calendario')}
          />
        )}
      </Stack>
    </Paper>
  );
}
