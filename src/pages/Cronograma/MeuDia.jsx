import React, { useEffect, useState, useCallback } from 'react';
import {
  Container,
  Paper,
  Typography,
  Stack,
  Box,
  Chip,
  Button,
  CircularProgress,
  TextField,
  ToggleButtonGroup,
  ToggleButton,
  Divider,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ScienceIcon from '@mui/icons-material/Science';
import RefreshIcon from '@mui/icons-material/Refresh';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { supabase } from '../../supabaseConfig';

export default function MeuDia({ userInfo }) {
  const [aulas, setAulas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [escopo, setEscopo] = useState(userInfo?.role === 'tecnico' ? 'minhas' : 'todas');
  const [materiaisDraft, setMateriaisDraft] = useState({});
  const [salvandoId, setSalvandoId] = useState(null);

  const carregarHoje = useCallback(async () => {
    setLoading(true);
    const ini = dayjs().startOf('day').toISOString();
    const fim = dayjs().endOf('day').toISOString();

    try {
      const { data, error } = await supabase
        .from('aulas')
        .select('id, assunto, laboratorio, horario_slot, data_inicio, data_fim, materiais, preparado, preparado_em, aula_tecnicos(tecnico_uid, ciente_em)')
        .eq('status', 'aprovada')
        .gte('data_inicio', ini)
        .lte('data_inicio', fim)
        .order('data_inicio', { ascending: true });

      if (error) throw error;

      const uid = userInfo?.uid;
      const filtradas = (data || []).filter((a) => {
        if (escopo !== 'minhas' || !uid) return true;
        return Array.isArray(a.aula_tecnicos) && a.aula_tecnicos.some((t) => t.tecnico_uid === uid);
      });

      setAulas(filtradas);
      const drafts = {};
      filtradas.forEach((a) => {
        drafts[a.id] = a.materiais || '';
      });
      setMateriaisDraft(drafts);
    } catch (err) {
      toast.error(err.message || 'Erro ao carregar agenda de hoje.');
    } finally {
      setLoading(false);
    }
  }, [escopo, userInfo?.uid]);

  useEffect(() => {
    carregarHoje();
  }, [carregarHoje]);

  const handleCiente = async (aula) => {
    setSalvandoId(`ciente:${aula.id}`);
    const { data, error } = await supabase.rpc('confirmar_ciencia_designacao', { p_aula_id: aula.id });
    setSalvandoId(null);
    if (error) {
      toast.error(error.message || 'Não foi possível confirmar ciência.');
      return;
    }
    toast.success('Ciência confirmada!');
    setAulas((prev) =>
      prev.map((a) =>
        a.id === aula.id
          ? {
              ...a,
              aula_tecnicos: (a.aula_tecnicos || []).map((t) =>
                t.tecnico_uid === userInfo?.uid ? { ...t, ciente_em: data || new Date().toISOString() } : t
              ),
            }
          : a
      )
    );
  };

  const handlePreparo = async (aula, proximaPreparada) => {
    setSalvandoId(`preparo:${aula.id}`);
    const mat = materiaisDraft[aula.id] ?? aula.materiais ?? '';
    const { error } = await supabase.rpc('marcar_preparo_aula', {
      p_aula_id: aula.id,
      p_preparada: proximaPreparada,
      p_materiais: mat,
    });
    setSalvandoId(null);
    if (error) {
      toast.error(error.message || 'Não foi possível atualizar o preparo.');
      return;
    }
    toast.success(proximaPreparada ? 'Bancada marcada como preparada!' : 'Preparo atualizado.');
    setAulas((prev) =>
      prev.map((a) =>
        a.id === aula.id
          ? { ...a, preparado: proximaPreparada, materiais: mat, preparado_em: proximaPreparada ? new Date().toISOString() : null }
          : a
      )
    );
  };

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
          mb={2.5}
        >
          <Box>
            <Typography variant="h5" fontWeight={700}>
              Meu Dia — {dayjs().format('dddd, DD/MM')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Linha do tempo de hoje com confirmação de ciência, preparo de bancada e materiais.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <ToggleButtonGroup
              size="small"
              exclusive
              value={escopo}
              onChange={(_, val) => val && setEscopo(val)}
            >
              <ToggleButton value="minhas">Minhas</ToggleButton>
              <ToggleButton value="todas">Todas de hoje</ToggleButton>
            </ToggleButtonGroup>
            <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={carregarHoje} disabled={loading}>
              Atualizar
            </Button>
            <Button
              size="small"
              variant="outlined"
              startIcon={<ContentCopyIcon />}
              disabled={loading || aulas.length === 0}
              onClick={() => {
                const linhas = [
                  `📅 *Resumo do Dia — ${dayjs().format('DD/MM/YYYY')}*`,
                  ...aulas.map(
                    (a) =>
                      `• ${a.horario_slot || dayjs(a.data_inicio).format('HH:mm')} | ${a.laboratorio}: *${a.assunto}*${a.preparado ? ' ✅' : ''}`
                  ),
                ];
                navigator.clipboard?.writeText(linhas.join('\n')).catch(() => {});
                toast.success('Resumo do dia copiado para o WhatsApp!');
              }}
            >
              Copiar Resumo
            </Button>
          </Stack>
        </Stack>

        {loading ? (
          <Box display="flex" justifyContent="center" py={6}>
            <CircularProgress size={32} />
          </Box>
        ) : aulas.length === 0 ? (
          <Typography variant="body1" color="text.secondary" align="center" sx={{ py: 5 }}>
            Nenhuma aula encontrada para hoje neste filtro.
          </Typography>
        ) : (
          <Stack spacing={2} divider={<Divider />}>
            {aulas.map((aula) => {
              const minhaDesignacao = (aula.aula_tecnicos || []).find((t) => t.tecnico_uid === userInfo?.uid);
              const jaCiente = Boolean(minhaDesignacao?.ciente_em);
              return (
                <Box key={aula.id} sx={{ py: 0.5 }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} mb={1}>
                    <Box>
                      <Typography variant="subtitle1" fontWeight={700}>
                        {aula.assunto || 'Aula prática'}
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" mt={0.5}>
                        <Chip size="small" color="primary" variant="outlined" label={aula.laboratorio || 'Lab'} />
                        <Chip
                          size="small"
                          label={aula.horario_slot || `${dayjs(aula.data_inicio).format('HH:mm')} – ${dayjs(aula.data_fim).format('HH:mm')}`}
                        />
                        {aula.preparado && <Chip size="small" color="success" label="Bancada preparada" />}
                      </Stack>
                    </Box>
                  </Stack>

                  <TextField
                    fullWidth
                    size="small"
                    label="Materiais de bancada (uso interno)"
                    value={materiaisDraft[aula.id] ?? ''}
                    onChange={(e) => setMateriaisDraft((p) => ({ ...p, [aula.id]: e.target.value }))}
                    sx={{ my: 1.25 }}
                  />

                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                    {minhaDesignacao && (
                      <Button
                        variant={jaCiente ? 'outlined' : 'contained'}
                        color="info"
                        startIcon={<CheckCircleIcon />}
                        disabled={jaCiente || salvandoId === `ciente:${aula.id}`}
                        onClick={() => handleCiente(aula)}
                        sx={{ minHeight: 44 }}
                      >
                        {jaCiente ? 'Ciência confirmada' : 'Confirmar ciência'}
                      </Button>
                    )}
                    <Button
                      variant={aula.preparado ? 'outlined' : 'contained'}
                      color="success"
                      startIcon={<ScienceIcon />}
                      disabled={salvandoId === `preparo:${aula.id}`}
                      onClick={() => handlePreparo(aula, !aula.preparado)}
                      sx={{ minHeight: 44 }}
                    >
                      {aula.preparado ? 'Desmarcar preparado' : 'Marcar preparado'}
                    </Button>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}
      </Paper>
    </Container>
  );
}
