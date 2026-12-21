import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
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
import { Building2, Edit2, Plus, Power, PowerOff, Search, Trash2 } from 'lucide-react';
import { supabase } from '../../supabaseConfig';
import { useLaboratorios } from '../../hooks/useLaboratorios';

export default function GerenciarLaboratorios() {
  const { todos, ativos, tipos, isLoading, refetch } = useLaboratorios();
  const [filtroStatus, setFiltroStatus] = useState('ativos');
  const [busca, setBusca] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLab, setEditingLab] = useState(null);
  const [formName, setFormName] = useState('');
  const [formTipo, setFormTipo] = useState('');
  const [formNovoTipo, setFormNovoTipo] = useState('');
  const [formSigla, setFormSigla] = useState('');
  const [formOrdem, setFormOrdem] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');

  // Estado do modal de desativação com análise de impacto (Fase 4)
  const [deactLab, setDeactLab] = useState(null);
  const [deactMotivo, setDeactMotivo] = useState('');
  const [deactDataEfetiva, setDeactDataEfetiva] = useState('');
  const [deactLoading, setDeactLoading] = useState(false);
  const [deactConfirming, setDeactConfirming] = useState(false);
  const [deactError, setDeactError] = useState('');
  const [impactItems, setImpactItems] = useState([]);
  const [impactAcoes, setImpactAcoes] = useState({});

  const tiposMap = useMemo(() => {
    const map = new Map();
    tipos.forEach((t) => map.set(t.id, t.name));
    return map;
  }, [tipos]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return todos.filter((lab) => {
      if (filtroStatus === 'ativos' && !lab.ativo) return false;
      if (filtroStatus === 'inativos' && lab.ativo) return false;
      if (!q) return true;
      return (
        lab.name.toLowerCase().includes(q) ||
        (lab.sigla || '').toLowerCase().includes(q) ||
        (tiposMap.get(lab.tipo) || lab.tipo).toLowerCase().includes(q)
      );
    });
  }, [todos, filtroStatus, busca, tiposMap]);

  const openCreate = () => {
    setEditingLab(null);
    setFormName('');
    setFormTipo(tipos[0]?.id || 'anatomia');
    setFormNovoTipo('');
    setFormSigla('');
    setFormOrdem(todos.length + 1);
    setDialogError('');
    setDialogOpen(true);
  };

  const openEdit = (lab) => {
    setEditingLab(lab);
    setFormName(lab.name);
    setFormTipo(lab.tipo);
    setFormNovoTipo('');
    setFormSigla(lab.sigla || '');
    setFormOrdem(lab.ordem || 0);
    setDialogError('');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formName.trim()) {
      setDialogError('Informe o nome do laboratório.');
      return;
    }

    setDialogError('');
    setSaving(true);
    try {
      if (editingLab) {
        if (typeof editingLab.dbId !== 'number') {
          throw new Error('Execute a migration da Fase 1 no Supabase antes de editar.');
        }
        const { error } = await supabase.rpc('editar_laboratorio', {
          p_id: editingLab.dbId,
          p_name: formName.trim(),
          p_tipo: formTipo,
          p_sigla: formSigla.trim() || null,
          p_ordem: Number(formOrdem) || 0,
        });
        if (error) throw error;
        setFeedback({ severity: 'success', message: `Laboratório "${formName.trim()}" atualizado.` });
      } else {
        const { error } = await supabase.rpc('criar_laboratorio', {
          p_name: formName.trim(),
          p_tipo: formTipo === '__novo__' ? '' : formTipo,
          p_sigla: formSigla.trim() || null,
          p_ordem: Number(formOrdem) || 0,
          p_novo_tipo_name: formTipo === '__novo__' ? formNovoTipo.trim() : null,
        });
        if (error) throw error;
        setFeedback({ severity: 'success', message: `Laboratório "${formName.trim()}" criado.` });
      }
      setDialogOpen(false);
      await refetch();
    } catch (err) {
      setDialogError(err.message || 'Erro ao salvar laboratório.');
    } finally {
      setSaving(false);
    }
  };

  const handleReativar = async (lab) => {
    if (typeof lab.dbId !== 'number') return;
    try {
      const { error } = await supabase.rpc('reativar_laboratorio', { p_id: lab.dbId });
      if (error) throw error;
      setFeedback({ severity: 'success', message: `Laboratório "${lab.name}" reativado.` });
      await refetch();
    } catch (err) {
      setFeedback({ severity: 'error', message: err.message });
    }
  };

  const handleExcluirSemHistorico = async (lab) => {
    if (typeof lab.dbId !== 'number') return;
    try {
      const { error } = await supabase.rpc('excluir_laboratorio_sem_historico', { p_id: lab.dbId });
      if (error) throw error;
      setFeedback({ severity: 'success', message: `Laboratório "${lab.name}" excluído.` });
      await refetch();
    } catch (err) {
      setFeedback({ severity: 'warning', message: err.message });
    }
  };

  const carregarImpacto = async (labId, dataStr) => {
    setDeactLoading(true);
    setDeactError('');
    try {
      const aPartirDe = dataStr ? new Date(`${dataStr}T00:00:00`).toISOString() : new Date().toISOString();
      const { data, error } = await supabase.rpc('analisar_impacto_laboratorio', {
        p_lab_id: labId,
        p_a_partir_de: aPartirDe,
      });
      if (error) throw error;
      const itens = data || [];
      setImpactItems(itens);
      const iniciais = {};
      itens.forEach((i) => {
        if (i.origem === 'aula') {
          iniciais[i.id] = { acao: 'remanejar', destino_id: '' };
        } else {
          iniciais[i.id] = { acao: 'manter', destino_id: null };
        }
      });
      setImpactAcoes(iniciais);
    } catch (err) {
      setDeactError(err.message || 'Erro ao analisar impacto.');
    } finally {
      setDeactLoading(false);
    }
  };

  const openDesativar = async (lab) => {
    if (typeof lab.dbId !== 'number') return;
    setDeactLab(lab);
    setDeactMotivo('');
    setDeactDataEfetiva('');
    setImpactItems([]);
    setImpactAcoes({});
    await carregarImpacto(lab.dbId, '');
  };

  const handleConfirmarDesativacao = async () => {
    if (!deactLab) return;
    const aulasImpactadas = impactItems.filter((i) => i.origem === 'aula');
    for (const aula of aulasImpactadas) {
      const dec = impactAcoes[aula.id];
      if (!dec || (dec.acao === 'remanejar' && !dec.destino_id)) {
        setDeactError(`Escolha um laboratório de destino (ou "Cancelar") para a aula "${aula.titulo}".`);
        return;
      }
    }

    setDeactError('');
    setDeactConfirming(true);
    try {
      const acoesPayload = impactItems.map((item) => ({
        id: item.id,
        acao: impactAcoes[item.id]?.acao || (item.origem === 'aula' ? 'remanejar' : 'manter'),
        destino_id:
          item.origem === 'aula' && impactAcoes[item.id]?.acao === 'remanejar'
            ? Number(impactAcoes[item.id].destino_id)
            : null,
      }));
      const aPartirDe = deactDataEfetiva
        ? new Date(`${deactDataEfetiva}T00:00:00`).toISOString()
        : new Date().toISOString();
      const { data, error } = await supabase.rpc('desativar_laboratorio', {
        p_lab_id: deactLab.dbId,
        p_motivo: deactMotivo.trim() || 'Desativado pela coordenação',
        p_a_partir_de: aPartirDe,
        p_acoes: acoesPayload,
      });
      if (error) throw error;
      setFeedback({
        severity: 'success',
        message: `Laboratório "${deactLab.name}" desativado. Remanejadas: ${data?.remanejadas ?? 0} · Canceladas: ${data?.canceladas ?? 0}.`,
      });
      setDeactLab(null);
      await refetch();
    } catch (err) {
      setDeactError(err.message || 'Erro ao desativar laboratório.');
    } finally {
      setDeactConfirming(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1100, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={3}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Building2 size={26} />
          <Box>
            <Typography variant="h5" fontWeight={700}>Gerenciar Laboratórios</Typography>
            <Typography variant="body2" color="text.secondary">
              Cadastro dinâmico de laboratórios, siglas e tipos (sem necessidade de deploy).
            </Typography>
          </Box>
        </Stack>
        <Button variant="contained" startIcon={<Plus size={18} />} onClick={openCreate}>
          Novo Laboratório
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
            placeholder="Buscar por nome, sigla ou tipo..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            InputProps={{ startAdornment: <Search size={16} style={{ marginRight: 8 }} /> }}
            sx={{ minWidth: { sm: 280 } }}
          />
          <ToggleButtonGroup
            size="small"
            exclusive
            value={filtroStatus}
            onChange={(_, val) => val && setFiltroStatus(val)}
          >
            <ToggleButton value="ativos">Ativos</ToggleButton>
            <ToggleButton value="inativos">Inativos</ToggleButton>
            <ToggleButton value="todos">Todos</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Ordem</TableCell>
              <TableCell>Nome</TableCell>
              <TableCell>Sigla (Mobile)</TableCell>
              <TableCell>Tipo</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filtrados.map((lab) => (
              <TableRow key={lab.slug} hover>
                <TableCell>{lab.ordem}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{lab.name}</TableCell>
                <TableCell>{lab.sigla || '—'}</TableCell>
                <TableCell>{tiposMap.get(lab.tipo) || lab.tipo}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={lab.ativo ? 'Ativo' : 'Inativo'}
                    color={lab.ativo ? 'success' : 'default'}
                    variant={lab.ativo ? 'filled' : 'outlined'}
                  />
                </TableCell>
                <TableCell align="right">
                  <Tooltip title="Editar">
                    <IconButton size="small" onClick={() => openEdit(lab)}>
                      <Edit2 size={16} />
                    </IconButton>
                  </Tooltip>
                  {lab.ativo ? (
                    <Tooltip title="Desativar (com análise de impacto)">
                      <IconButton size="small" color="warning" onClick={() => openDesativar(lab)}>
                        <PowerOff size={16} />
                      </IconButton>
                    </Tooltip>
                  ) : (
                    <Tooltip title="Reativar">
                      <IconButton size="small" color="success" onClick={() => handleReativar(lab)}>
                        <Power size={16} />
                      </IconButton>
                    </Tooltip>
                  )}
                  <Tooltip title="Excluir (apenas se não tiver histórico)">
                    <IconButton size="small" color="error" onClick={() => handleExcluirSemHistorico(lab)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
            {!isLoading && filtrados.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                  Nenhum laboratório encontrado.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{editingLab ? 'Editar Laboratório' : 'Novo Laboratório'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField
              autoFocus
              label="Nome do Laboratório"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              fullWidth
              required
            />
            <TextField
              label="Sigla para Mobile (opcional)"
              placeholder="Ex.: Anat 1"
              value={formSigla}
              onChange={(e) => setFormSigla(e.target.value)}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>Tipo</InputLabel>
              <Select
                label="Tipo"
                value={formTipo}
                onChange={(e) => setFormTipo(e.target.value)}
              >
                {tipos.map((t) => (
                  <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>
                ))}
                {!editingLab && <MenuItem value="__novo__">+ Criar novo tipo...</MenuItem>}
              </Select>
            </FormControl>
            {formTipo === '__novo__' && (
              <TextField
                label="Nome do Novo Tipo"
                value={formNovoTipo}
                onChange={(e) => setFormNovoTipo(e.target.value)}
                fullWidth
                required
              />
            )}
            <TextField
              label="Ordem de exibição"
              type="number"
              value={formOrdem}
              onChange={(e) => setFormOrdem(e.target.value)}
              fullWidth
            />
            {editingLab && (
              <Alert severity="info">
                Se alterar o nome, todas as aulas e eventos históricos desse laboratório serão atualizados automaticamente na mesma transação.
              </Alert>
            )}
            {dialogError && (
              <Alert severity="error" onClose={() => setDialogError('')}>
                {dialogError}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancelar</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal de Análise de Impacto e Desativação (Fase 4) */}
      <Dialog open={Boolean(deactLab)} onClose={() => !deactConfirming && setDeactLab(null)} fullWidth maxWidth="md">
        <DialogTitle>Desativar "{deactLab?.name}"</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField
              label="Motivo da desativação"
              placeholder="Ex.: Reforma preventiva, fechamento temporário..."
              value={deactMotivo}
              onChange={(e) => setDeactMotivo(e.target.value)}
              fullWidth
            />
            <TextField
              label="Desativar a partir de (opcional — vazio = imediato)"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={deactDataEfetiva}
              onChange={(e) => {
                const novaData = e.target.value;
                setDeactDataEfetiva(novaData);
                if (deactLab?.dbId) carregarImpacto(deactLab.dbId, novaData);
              }}
              fullWidth
            />
            {deactLoading ? (
              <Box display="flex" justifyContent="center" py={3}>
                <CircularProgress size={28} />
              </Box>
            ) : impactItems.length === 0 ? (
              <Alert severity="success">
                Nenhuma aula futura ou evento ativo será afetado. A desativação pode ser confirmada com segurança.
              </Alert>
            ) : (
              <>
                <Alert severity="warning">
                  Foram encontrados {impactItems.filter((i) => i.origem === 'aula').length} aula(s) e{' '}
                  {impactItems.filter((i) => i.origem === 'evento').length} evento(s) futuros. Defina o destino de cada aula:
                </Alert>
                <TableContainer component={Paper} variant="outlined">
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Data</TableCell>
                        <TableCell>Atividade</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Decisão</TableCell>
                        <TableCell>Destino (se remanejar)</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {impactItems.map((item) => {
                        const dec = impactAcoes[item.id] || { acao: 'remanejar', destino_id: '' };
                        const destinos = ativos
                          .filter((l) => l.dbId && l.dbId !== deactLab?.dbId)
                          .sort((a, b) => (a.tipo === deactLab?.tipo ? -1 : b.tipo === deactLab?.tipo ? 1 : 0));
                        return (
                          <TableRow key={`${item.origem}-${item.id}`}>
                            <TableCell>{new Date(item.data_inicio).toLocaleDateString('pt-BR')} {item.horario_slot || ''}</TableCell>
                            <TableCell>{item.titulo}</TableCell>
                            <TableCell><Chip size="small" label={item.status} /></TableCell>
                            <TableCell>
                              {item.origem === 'aula' ? (
                                <Select
                                  size="small"
                                  value={dec.acao}
                                  onChange={(e) =>
                                    setImpactAcoes((prev) => ({
                                      ...prev,
                                      [item.id]: { ...dec, acao: e.target.value },
                                    }))
                                  }
                                >
                                  <MenuItem value="remanejar">Remanejar</MenuItem>
                                  <MenuItem value="cancelar">Cancelar aula</MenuItem>
                                </Select>
                              ) : (
                                <Select
                                  size="small"
                                  value={dec.acao || 'manter'}
                                  onChange={(e) =>
                                    setImpactAcoes((prev) => ({
                                      ...prev,
                                      [item.id]: { ...dec, acao: e.target.value, destino_id: null },
                                    }))
                                  }
                                >
                                  <MenuItem value="manter">Manter histórico</MenuItem>
                                  <MenuItem value="cancelar">Cancelar evento</MenuItem>
                                </Select>
                              )}
                            </TableCell>
                            <TableCell>
                              {item.origem === 'aula' && dec.acao === 'remanejar' && (
                                <Select
                                  size="small"
                                  displayEmpty
                                  value={dec.destino_id}
                                  onChange={(e) =>
                                    setImpactAcoes((prev) => ({
                                      ...prev,
                                      [item.id]: { ...dec, destino_id: e.target.value },
                                    }))
                                  }
                                  sx={{ minWidth: 180 }}
                                >
                                  <MenuItem value=""><em>Selecione o destino...</em></MenuItem>
                                  {destinos.map((d) => (
                                    <MenuItem key={d.dbId} value={d.dbId}>
                                      {d.name}{d.tipo === deactLab?.tipo ? ' (mesmo tipo)' : ''}
                                    </MenuItem>
                                  ))}
                                </Select>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              </>
            )}
            {deactError && (
              <Alert severity="error" onClose={() => setDeactError('')}>
                {deactError}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeactLab(null)} disabled={deactConfirming}>Voltar</Button>
          <Button
            variant="contained"
            color="warning"
            onClick={handleConfirmarDesativacao}
            disabled={deactLoading || deactConfirming}
          >
            {deactConfirming ? 'Aplicando...' : 'Confirmar Desativação'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
