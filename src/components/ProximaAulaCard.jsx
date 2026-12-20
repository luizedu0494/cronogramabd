import React, { useEffect, useMemo, useState } from 'react';
import { Paper, Typography, Chip, Stack } from '@mui/material';
import dayjs from 'dayjs';

function resolverDataAula(val) {
  if (!val) return null;
  const d = val?.toDate ? dayjs(val.toDate()) : dayjs(val);
  return d.isValid() ? d : null;
}

export default function ProximaAulaCard({ aulasHoje = [] }) {
  const [agora, setAgora] = useState(() => dayjs());

  useEffect(() => {
    const timer = setInterval(() => setAgora(dayjs()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const proxima = useMemo(() => {
    return (aulasHoje || [])
      .map((a) => {
        const inicio = resolverDataAula(a.dataInicio);
        const termino = resolverDataAula(a.dataFim) || (inicio ? inicio.add(2, 'hour') : null);
        return { ...a, inicio, termino };
      })
      .filter((a) => a.inicio && a.termino && a.termino.isAfter(agora))
      .sort((a, b) => a.inicio.diff(b.inicio))[0];
  }, [aulasHoje, agora]);

  if (!proxima) return null;

  const emAndamento = proxima.inicio.isBefore(agora);
  const min = Math.max(0, proxima.inicio.diff(agora, 'minute'));
  const urgente = !emAndamento && min <= 30;
  const tempoLabel =
    min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}min` : `${min} min`;
  const horarioTexto =
    proxima.horarioSlot ||
    `${proxima.inicio.format('HH:mm')} – ${proxima.termino.format('HH:mm')}`;

  return (
    <Paper
      variant="outlined"
      role="status"
      aria-live="polite"
      sx={{
        p: 2,
        mb: 2,
        borderRadius: 2,
        borderColor: emAndamento
          ? 'success.main'
          : urgente
            ? 'warning.main'
            : 'primary.main',
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
        <Chip
          size="small"
          color={emAndamento ? 'success' : urgente ? 'warning' : 'primary'}
          label={emAndamento ? 'Em andamento agora' : `Próxima aula em ${tempoLabel}`}
          sx={{ fontWeight: 700 }}
        />
        <Typography fontWeight={700}>{proxima.assunto || 'Aula'}</Typography>
        <Typography variant="body2" color="text.secondary">
          {proxima.laboratorioSelecionado || proxima.laboratorio || 'Lab'} · {horarioTexto}
        </Typography>
      </Stack>
    </Paper>
  );
}
