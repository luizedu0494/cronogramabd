import React, { useEffect, useState, useCallback } from 'react';
import {
  Container,
  Paper,
  Typography,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Button,
  Box,
  CircularProgress,
  Stack,
  Chip,
} from '@mui/material';
import RestoreFromTrashIcon from '@mui/icons-material/RestoreFromTrash';
import RefreshIcon from '@mui/icons-material/Refresh';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { supabase } from '../../supabaseConfig';

export default function GerenciarLixeira() {
  const [itens, setItens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [restaurandoId, setRestaurandoId] = useState(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('listar_lixeira_aulas', { p_limite: 100 });
    if (error) {
      toast.error(error.message || 'Erro ao carregar lixeira.');
    } else {
      setItens(data || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const restaurar = async (id) => {
    setRestaurandoId(id);
    const { error } = await supabase.rpc('restaurar_aula_da_lixeira', { p_aula_id: id });
    setRestaurandoId(null);
    if (error) {
      toast.error(error.message || 'Não foi possível restaurar esta aula.');
      return;
    }
    toast.success('Aula restaurada para o cronograma.');
    carregar();
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Paper elevation={2} sx={{ p: { xs: 2, sm: 3 }, borderRadius: 3 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
          mb={2}
        >
          <Box>
            <Typography variant="h5" fontWeight={700}>
              Lixeira de Aulas (30 dias)
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Aulas excluídas ficam disponíveis aqui por 30 dias antes do expurgo automático.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshIcon />}
            onClick={carregar}
            disabled={loading}
          >
            Atualizar
          </Button>
        </Stack>

        {loading ? (
          <Box display="flex" justifyContent="center" py={5}>
            <CircularProgress size={32} />
          </Box>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Aula</TableCell>
                  <TableCell>Laboratório</TableCell>
                  <TableCell>Data da aula</TableCell>
                  <TableCell>Excluída em</TableCell>
                  <TableCell align="right">Ação</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {itens.map((i) => (
                  <TableRow key={i.aula_id} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{i.assunto || 'Sem título'}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={i.laboratorio || '—'} />
                    </TableCell>
                    <TableCell>
                      {i.data_inicio ? dayjs(i.data_inicio).format('DD/MM/YYYY HH:mm') : '—'}
                    </TableCell>
                    <TableCell>
                      {i.excluido_em ? dayjs(i.excluido_em).format('DD/MM/YYYY HH:mm') : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="contained"
                        startIcon={<RestoreFromTrashIcon />}
                        disabled={restaurandoId === i.aula_id}
                        onClick={() => restaurar(i.aula_id)}
                      >
                        {restaurandoId === i.aula_id ? 'Restaurando...' : 'Restaurar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {itens.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                      A lixeira está vazia.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Box>
        )}
      </Paper>
    </Container>
  );
}
