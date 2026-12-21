import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { Check, Edit2, GitMerge, GraduationCap, Plus, PowerOff, Search } from 'lucide-react';
import { supabase } from '../../supabaseConfig';
import { useProfessores } from '../../hooks/useProfessores';

function normalizar(texto) {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export default function GerenciarProfessores() {
  const { todos, ativos, pendentes, isLoading, refetch } = useProfessores(true);
  const [filtro, setFiltro] = useState('ativos');
  const [busca, setBusca] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const [mergeSource, setMergeSource] = useState(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeError, setMergeError] = useState('');

  const parecidos = useMemo(() => {
    const q = normalizar(nome);
    if (q.length < 3) return [];
    return todos.filter(
      (p) => p.id !== editing?.id && normalizar(p.nome).includes(q)
    );
  }, [nome, todos, editing]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca);
    return todos.filter((p) => {
      if (filtro === 'ativos' && !p.ativo) return false;
      if (filtro === 'pendentes' && !p.pendente_aprovacao) return false;
      if (filtro === 'inativos' && (p.ativo || p.pendente_aprovacao)) return false;
      if (!q) return true;
      return normalizar(p.nome).includes(q) || normalizar(p.email).includes(q);
    });
  }, [todos, filtro, busca]);

  const openCreate = () => {
    setEditing(null);
    setNome('');
    setEmail('');
    setTelefone('');
    setObservacao('');
    setDialogError('');
    setDialogOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setNome(p.nome || '');
    setEmail(p.email || '');
    setTelefone(p.telefone || '');
    setObservacao(p.observacao || '');
    setDialogError('');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!nome.trim()) {
      setDialogError('Informe o nome do professor.');
      return;
    }
    setDialogError('');
    setSaving(true);
    try {
      if (editing) {
        const { error } = await supabase.rpc('editar_professor', {
          p_id: editing.id,
          p_nome: nome.trim(),
          p_email: email.trim() || null,
          p_telefone: telefone.trim() || null,
          p_observacao: observacao.trim() || null,
        });
        if (error) throw error;
        setFeedback({ severity: 'success', message: `Professor "${nome.trim()}" atualizado.` });
      } else {
        const { error } = await supabase.rpc('criar_professor', {
          p_nome: nome.trim(),
          p_email: email.trim() || null,
          p_telefone: telefone.trim() || null,
          p_observacao: observacao.trim() || null,
        });
        if (error) throw error;
        setFeedback({ severity: 'success', message: `Professor "${nome.trim()}" cadastrado.` });
      }
      setDialogOpen(false);
      await refetch();
    } catch (err) {
      setDialogError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAprovar = async (p) => {
    try {
      const { error } = await supabase.rpc('aprovar_professor', { p_id: p.id });
      if (error) throw error;
      setFeedback({ severity: 'success', message: `Professor "${p.nome}" aprovado.` });
      await refetch();
    } catch (err) {
      setFeedback({ severity: 'error', message: err.message });
    }
  };

  const handleDesativar = async (p) => {
    try {
      const { error } = await supabase.rpc('desativar_professor', { p_id: p.id, p_substituto_id: null });
      if (error) throw error;
      setFeedback({ severity: 'success', message: `Professor "${p.nome}" desativado.` });
      await refetch();
    } catch (err) {
      setFeedback({ severity: 'error', message: err.message });
    }
  };

  const handleMerge = async () => {
    if (!mergeSource || !mergeTargetId) return;
    try {
      const { error } = await supabase.rpc('mesclar_professores', {
        p_origem_id: mergeSource.id,
        p_destino_id: mergeTargetId,
      });
      if (error) throw error;
      setFeedback({ severity: 'success', message: `Aulas de "${mergeSource.nome}" unificadas com sucesso.` });
      setMergeSource(null);
      setMergeTargetId('');
      setMergeError('');
      await refetch();
    } catch (err) {
      setMergeError(err.message);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1100, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={3}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <GraduationCap size={26} />
          <Box>
            <Typography variant="h5" fontWeight={700}>Gerenciar Professores</Typography>
            <Typography variant="body2" color="text.secondary">
              Cadastro de referência para os técnicos (oculto no modo visitante público).
            </Typography>
          </Box>
        </Stack>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>
          Novo Professor
        </Button>
      </Stack>

      {feedback && (
        <Alert severity={feedback.severity} onClose={() => setFeedback(null)} sx={{ mb: 2 }}>
          {feedback.message}
        </Alert>
      )}

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            placeholder="Buscar professor por nome ou e-mail..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            InputProps={{ startAdornment: <Search size={16} style={{ marginRight: 8 }} /> }}
            sx={{ minWidth: { sm: 280 } }}
          />
          <ToggleButtonGroup
            size="small"
            exclusive
            value={filtro}
            onChange={(_, val) => val && setFiltro(val)}
          >
            <ToggleButton value="ativos">Ativos</ToggleButton>
            <ToggleButton value="pendentes">Sugestões ({pendentes.length})</ToggleButton>
            <ToggleButton value="inativos">Inativos</ToggleButton>
            <ToggleButton value="todos">Todos</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Nome</TableCell>
              <TableCell>E-mail</TableCell>
              <TableCell>Telefone</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtrados.map((p) => (
              <TableRow key={p.id} hover>
                <TableCell sx={{ fontWeight: 600 }}>{p.nome}</TableCell>
                <TableCell>{p.email || '—'}</TableCell>
                <TableCell>{p.telefone || '—'}</TableCell>
                <TableCell>
                  {p.pendente_aprovacao ? (
                    <Chip size="small" label="Sugestão pendente" color="warning" />
                  ) : (
                    <Chip size="small" label={p.ativo ? 'Ativo' : 'Inativo'} color={p.ativo ? 'success' : 'default'} variant={p.ativo ? 'filled' : 'outlined'} />
                  )}
                </TableCell>
                <TableCell align="right">
                  {p.pendente_aprovacao && (
                    <Tooltip title="Aprovar sugestão">
                      <IconButton size="small" color="success" onClick={() => handleAprovar(p)}>
                        <Check size={16} />
                      </IconButton>
                    </Tooltip>
                  )}
                  <Tooltip title="Editar">
                    <IconButton size="small" onClick={() => openEdit(p)}>
                      <Edit2 size={16} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Mesclar duplicado em outro professor">
                    <IconButton size="small" onClick={() => { setMergeSource(p); setMergeTargetId(''); }}>
                      <GitMerge size={16} />
                    </IconButton>
                  </Tooltip>
                  {p.ativo && (
                    <Tooltip title="Desativar">
                      <IconButton size="small" color="warning" onClick={() => handleDesativar(p)}>
                        <PowerOff size={16} />
                      </IconButton>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!isLoading && filtrados.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  Nenhum professor encontrado.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{editing ? 'Editar Professor' : 'Novo Professor'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField autoFocus label="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} fullWidth required />
            {parecidos.length > 0 && (
              <Alert severity="info">
                Já existe(m) cadastro(s) parecido(s): {parecidos.slice(0, 3).map((p) => p.nome).join(', ')}. Verifique se é a mesma pessoa.
              </Alert>
            )}
            <TextField label="E-mail (opcional)" value={email} onChange={(e) => setEmail(e.target.value)} fullWidth />
            <TextField label="Telefone (opcional)" value={telefone} onChange={(e) => setTelefone(e.target.value)} fullWidth />
            <TextField label="Observação (opcional)" value={observacao} onChange={(e) => setObservacao(e.target.value)} fullWidth multiline rows={2} />
            {dialogError && <Alert severity="error" onClose={() => setDialogError('')}>{dialogError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancelar</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(mergeSource)} onClose={() => setMergeSource(null)} fullWidth maxWidth="xs">
        <DialogTitle>Unificar "{mergeSource?.nome}"</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <Typography variant="body2" color="text.secondary">
              Todas as aulas de <strong>{mergeSource?.nome}</strong> serão transferidas para o professor escolhido abaixo, e este cadastro será desativado.
            </Typography>
            <Select
              displayEmpty
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
              fullWidth
            >
              <MenuItem value=""><em>Selecione o professor definitivo...</em></MenuItem>
              {ativos.filter((p) => p.id !== mergeSource?.id).map((p) => (
                <MenuItem key={p.id} value={p.id}>{p.nome}</MenuItem>
              ))}
            </Select>
            {mergeError && <Alert severity="error" onClose={() => setMergeError('')}>{mergeError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMergeSource(null)}>Cancelar</Button>
          <Button variant="contained" onClick={handleMerge} disabled={!mergeTargetId}>Unificar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
