import React, { useMemo } from 'react';
import {
  Drawer,
  Box,
  Typography,
  IconButton,
  Divider,
  Stack,
  LinearProgress,
  Chip,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FlashOnIcon from '@mui/icons-material/FlashOn';
import dayjs from 'dayjs';
import { useLaboratorios } from '../hooks/useLaboratorios';
import { BLOCOS_HORARIO } from '../constants/horarios';
import { getBlocosLivresLab } from '../utils/horariosLivres';

export default function RaioXDiaDrawer({
  open,
  onClose,
  dia,
  aulas = [],
  eventos = [],
  podeAgendar,
  onQuickBook,
}) {
  const { ativos: labsAtivos } = useLaboratorios();
  const dataFmt = dia ? dayjs(dia).format('YYYY-MM-DD') : '';

  const { turnos, labsComHorariosLivres } = useMemo(() => {
    if (!dia) return { turnos: [], labsComHorariosLivres: [] };
    const totalLabs = Math.max((labsAtivos || []).length, 1);

    const aulasDia = (aulas || []).filter((a) => dayjs(a.start).isSame(dia, 'day'));

    const labsDisponiveis = (labsAtivos || [])
      .map((lab) => ({
        lab,
        blocosLivres: getBlocosLivresLab(dia, lab.name, aulas, eventos),
      }))
      .filter((item) => item.blocosLivres.length > 0);

    const contarTurno = (chaveTurno) => {
      const slotsTurno = BLOCOS_HORARIO.filter((b) => (b.turno || '').toLowerCase() === chaveTurno);
      const cap = totalLabs * Math.max(slotsTurno.length, 1);
      const ocup = aulasDia.filter((a) => {
        const h = dayjs(a.start).hour();
        if (chaveTurno === 'matutino') return h < 12;
        if (chaveTurno === 'vespertino') return h >= 12 && h < 18;
        return h >= 18;
      }).length;
      return Math.min(100, Math.round((ocup / cap) * 100));
    };

    return {
      turnos: [
        { label: 'Manhã', pct: contarTurno('matutino') },
        { label: 'Tarde', pct: contarTurno('vespertino') },
        { label: 'Noite', pct: contarTurno('noturno') },
      ],
      labsComHorariosLivres: labsDisponiveis,
    };
  }, [dia, aulas, eventos, labsAtivos]);

  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 400 }, p: 2.5 } }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={1.5}>
        <Box>
          <Typography variant="h6" fontWeight={700}>
            {podeAgendar ? 'Marcação Rápida & Ocupação' : 'Horários Livres'}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'capitalize' }}>
            {dia ? dayjs(dia).format('dddd, DD [de] MMMM') : ''}
          </Typography>
        </Box>
        <IconButton onClick={onClose} aria-label="Fechar Ocupação">
          <CloseIcon />
        </IconButton>
      </Box>

      <Divider sx={{ mb: 2 }} />

      <Typography variant="subtitle2" fontWeight={700} gutterBottom>
        Ocupação por Turno
      </Typography>
      <Stack spacing={1.5} mb={3}>
        {turnos.map((t) => (
          <Box key={t.label}>
            <Box display="flex" justifyContent="space-between" mb={0.5}>
              <Typography variant="body2" fontWeight={600}>{t.label}</Typography>
              <Typography variant="caption" color="text.secondary">{t.pct}% ocupado</Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={t.pct}
              color={t.pct > 80 ? 'error' : t.pct > 50 ? 'warning' : 'success'}
              sx={{ height: 8, borderRadius: 4 }}
            />
          </Box>
        ))}
      </Stack>

      <Typography variant="subtitle2" fontWeight={700} gutterBottom>
        Horários Disponíveis ({labsComHorariosLivres.length} lab{labsComHorariosLivres.length !== 1 ? 's' : ''})
      </Typography>
      {labsComHorariosLivres.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Nenhum horário livre encontrado neste dia.
        </Typography>
      ) : (
        <Stack spacing={1.25}>
          {labsComHorariosLivres.map(({ lab, blocosLivres }) => (
            <Box
              key={lab.id || lab.name}
              sx={{
                p: 1.25,
                borderRadius: 2,
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Box display="flex" alignItems="center" justifyContent="space-between" gap={1} mb={0.75}>
                <Typography variant="body2" fontWeight={700}>{lab.name}</Typography>
                {blocosLivres.length === BLOCOS_HORARIO.length ? (
                  <Chip size="small" color="success" variant="outlined" label="Livre o dia todo" sx={{ height: 20, fontSize: '0.68rem' }} />
                ) : (
                  <Chip size="small" color="info" variant="outlined" label={`${blocosLivres.length} livre(s)`} sx={{ height: 20, fontSize: '0.68rem' }} />
                )}
              </Box>
              <Box display="flex" flexWrap="wrap" gap={0.6}>
                {blocosLivres.map((b) => (
                  <Chip
                    key={b.value}
                    size="small"
                    icon={podeAgendar ? <FlashOnIcon sx={{ fontSize: 14 }} /> : undefined}
                    label={b.label}
                    color={podeAgendar ? 'primary' : 'default'}
                    variant="outlined"
                    onClick={
                      podeAgendar
                        ? () => {
                            onClose?.();
                            onQuickBook?.({
                              data: dataFmt,
                              labNome: lab.name,
                              horario: b.value,
                            });
                          }
                        : undefined
                    }
                    sx={{
                      fontSize: '0.72rem',
                      cursor: podeAgendar ? 'pointer' : 'default',
                    }}
                  />
                ))}
              </Box>
            </Box>
          ))}
        </Stack>
      )}
    </Drawer>
  );
}
