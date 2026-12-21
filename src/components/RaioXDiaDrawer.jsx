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
  Button,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FlashOnIcon from '@mui/icons-material/FlashOn';
import dayjs from 'dayjs';
import { useLaboratorios } from '../hooks/useLaboratorios';
import { BLOCOS_HORARIO } from '../constants/horarios';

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

  const { turnos, labsLivresDia } = useMemo(() => {
    if (!dia) return { turnos: [], labsLivresDia: [] };
    const totalLabs = Math.max((labsAtivos || []).length, 1);

    const aulasDia = (aulas || []).filter((a) => dayjs(a.start).isSame(dia, 'day'));
    const eventosDia = (eventos || []).filter(
      (ev) => !dayjs(dia).isBefore(dayjs(ev.start), 'day') && !dayjs(dia).isAfter(dayjs(ev.end), 'day')
    );

    const ocupadoLab = new Set(aulasDia.map((a) => a.laboratorio));
    const bloqueioGeral = eventosDia.some((ev) => !ev.laboratorio || ev.laboratorio === 'Todos');
    eventosDia.forEach((ev) => ev.laboratorio && ocupadoLab.add(ev.laboratorio));

    const livres = bloqueioGeral
      ? []
      : (labsAtivos || []).filter((l) => !ocupadoLab.has(l.name));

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
        { label: 'Manhã', pct: contarTurno('matutino'), slotDefault: BLOCOS_HORARIO.find((b) => b.turno === 'matutino')?.value },
        { label: 'Tarde', pct: contarTurno('vespertino'), slotDefault: BLOCOS_HORARIO.find((b) => b.turno === 'vespertino')?.value },
        { label: 'Noite', pct: contarTurno('noturno'), slotDefault: BLOCOS_HORARIO.find((b) => b.turno === 'noturno')?.value },
      ],
      labsLivresDia: livres,
    };
  }, [dia, aulas, eventos, labsAtivos]);

  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 380 }, p: 2.5 } }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={1.5}>
        <Box>
          <Typography variant="h6" fontWeight={700}>
            {podeAgendar ? 'Marcação Rápida & Ocupação' : 'Laboratórios Livres'}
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
        Laboratórios 100% Livres Hoje ({labsLivresDia.length})
      </Typography>
      {labsLivresDia.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Nenhum laboratório livre o dia inteiro.
        </Typography>
      ) : (
        <Stack spacing={1}>
          {labsLivresDia.map((lab) => (
            <Box
              key={lab.id || lab.name}
              sx={{
                p: 1.25,
                borderRadius: 2,
                border: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Box>
                <Typography variant="body2" fontWeight={700}>{lab.name}</Typography>
                {lab.tipo && <Chip size="small" label={lab.tipo} sx={{ mt: 0.25, height: 20, fontSize: '0.68rem' }} />}
              </Box>
              {podeAgendar && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<FlashOnIcon />}
                  onClick={() => {
                    onClose?.();
                    onQuickBook?.({
                      data: dataFmt,
                      labNome: lab.name,
                      horario: BLOCOS_HORARIO[0]?.value,
                    });
                  }}
                >
                  Agendar
                </Button>
              )}
            </Box>
          ))}
        </Stack>
      )}
    </Drawer>
  );
}
