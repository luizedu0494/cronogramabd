import React, { useEffect, useMemo, useState } from 'react';
import { Paper, Typography, Chip, Stack } from '@mui/material';
import dayjs from 'dayjs';
import { supabase } from '../supabaseConfig';

function resolverDataAula(val) {
  if (!val) return null;
  const d = val?.toDate ? dayjs(val.toDate()) : dayjs(val);
  return d.isValid() ? d : null;
}

export default function ProximaAulaCard({ aulasHoje = [] }) {
  const [agora, setAgora] = useState(() => dayjs());
  const [proximaFutura, setProximaFutura] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setAgora(dayjs()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const proximaHoje = useMemo(() => {
    return (aulasHoje || [])
      .map((a) => {
        const inicio = resolverDataAula(a.dataInicio);
        const termino = resolverDataAula(a.dataFim) || (inicio ? inicio.add(2, 'hour') : null);
        return { ...a, inicio, termino };
      })
      .filter((a) => a.inicio && a.termino && a.termino.isAfter(agora))
      .sort((a, b) => a.inicio.diff(b.inicio))[0];
  }, [aulasHoje, agora]);

  useEffect(() => {
    if (proximaHoje) {
      setProximaFutura(null);
      return;
    }

    let ativo = true;
    const buscarProximaFutura = async () => {
      try {
        const fimHoje = dayjs().endOf('day').toISOString();
        const em7Dias = dayjs().add(7, 'day').endOf('day').toISOString();
        const { data } = await supabase
          .from('aulas')
          .select('id, assunto, laboratorio, horario_slot, data_inicio, data_fim')
          .eq('status', 'aprovada')
          .gt('data_inicio', fimHoje)
          .lte('data_inicio', em7Dias)
          .order('data_inicio', { ascending: true })
          .limit(1);

        if (ativo && data && data.length > 0) {
          setProximaFutura(data[0]);
        }
      } catch {
        // Ignora erro silenciosamente (ex.: offline)
      }
    };

    buscarProximaFutura();
    return () => {
      ativo = false;
    };
  }, [proximaHoje]);

  if (!proximaHoje && !proximaFutura) return null;

  if (!proximaHoje && proximaFutura) {
    const inicioFut = dayjs(proximaFutura.data_inicio);
    const ehAmanha = inicioFut.isSame(agora.add(1, 'day'), 'day');
    const diaLabel = ehAmanha ? 'Amanhã' : inicioFut.format('ddd, DD/MM');
    const horarioTexto = proximaFutura.horario_slot || inicioFut.format('HH:mm');

    return (
      <Paper
        variant="outlined"
        role="status"
        aria-live="polite"
        sx={{ p: 2, mb: 2, borderRadius: 2, borderColor: 'divider' }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
          <Chip
            size="small"
            color="info"
            variant="outlined"
            label={`Próxima: ${diaLabel}, ${inicioFut.format('HH:mm')}`}
            sx={{ fontWeight: 700 }}
          />
          <Typography fontWeight={700}>{proximaFutura.assunto || 'Aula'}</Typography>
          <Typography variant="body2" color="text.secondary">
            {proximaFutura.laboratorio || 'Lab'} · {horarioTexto}
          </Typography>
        </Stack>
      </Paper>
    );
  }

  const emAndamento = proximaHoje.inicio.isBefore(agora);
  const min = Math.max(0, proximaHoje.inicio.diff(agora, 'minute'));
  const minRestantes = Math.max(1, proximaHoje.termino.diff(agora, 'minute'));
  const urgente = !emAndamento && min <= 30;
  const formatarDuracao = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m} min`);
  const tempoLabel = formatarDuracao(min);
  const restanteLabel = formatarDuracao(minRestantes);
  const horarioTexto =
    proximaHoje.horarioSlot ||
    `${proximaHoje.inicio.format('HH:mm')} – ${proximaHoje.termino.format('HH:mm')}`;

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
          label={emAndamento ? `AGORA • termina em ${restanteLabel}` : `Próxima aula em ${tempoLabel}`}
          sx={{ fontWeight: 700 }}
        />
        <Typography fontWeight={700}>{proximaHoje.assunto || 'Aula'}</Typography>
        <Typography variant="body2" color="text.secondary">
          {proximaHoje.laboratorioSelecionado || proximaHoje.laboratorio || 'Lab'} · {horarioTexto}
        </Typography>
      </Stack>
    </Paper>
  );
}
