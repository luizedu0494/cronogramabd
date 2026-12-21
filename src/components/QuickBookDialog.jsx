import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  Chip,
  Typography,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Stack,
  CircularProgress,
  Alert,
} from '@mui/material';
import FlashOnIcon from '@mui/icons-material/FlashOn';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { supabase } from '../supabaseConfig';
import { LISTA_CURSOS } from '../constants/cursos';
import { BLOCOS_HORARIO } from '../constants/horarios';
import { useLaboratorios } from '../hooks/useLaboratorios';
import { isBlocoOcupado } from '../utils/horariosLivres';

export default function QuickBookDialog({
  open,
  onClose,
  initialData,
  userInfo,
  aulas = [],
  eventos = [],
  onSuccess,
  onOpenFullForm,
}) {
  const { ativos: labsAtivos } = useLaboratorios();
  const [assunto, setAssunto] = useState('');
  const [tipo, setTipo] = useState('aula');
  const [cursos, setCursos] = useState([]);
  const [laboratorio, setLaboratorio] = useState('');
  const [horario, setHorario] = useState('');
  const [dataStr, setDataStr] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAssunto('');
    setTipo('aula');
    setCursos([]);
    const labInit = initialData?.labNome || '';
    const dataInit = initialData?.data || dayjs().format('YYYY-MM-DD');
    setLaboratorio(labInit);
    setDataStr(dataInit);
    const horInit = initialData?.horario || BLOCOS_HORARIO.find((b) => !isBlocoOcupado(dataInit, labInit, b, aulas, eventos))?.value || '';
    setHorario(horInit);
  }, [open, initialData, aulas, eventos]);

  const blocosStatus = BLOCOS_HORARIO.map((b) => ({
    ...b,
    ocupado: Boolean(laboratorio && dataStr && isBlocoOcupado(dataStr, laboratorio, b, aulas, eventos)),
  }));
  const algumLivre = blocosStatus.some((b) => !b.ocupado);
  const horarioSelecionadoOcupado = blocosStatus.find((b) => b.value === horario)?.ocupado;

  useEffect(() => {
    if (!open || !laboratorio || !dataStr) return;
    if (!horario || horarioSelecionadoOcupado) {
      const primeiroLivre = blocosStatus.find((b) => !b.ocupado);
      if (primeiroLivre && primeiroLivre.value !== horario) {
        setHorario(primeiroLivre.value);
      }
    }
  }, [open, laboratorio, dataStr, horario, horarioSelecionadoOcupado, blocosStatus]);

  const isCoordenador = userInfo?.role === 'coordenador';

  const toggleCurso = (val) => {
    setCursos((prev) => (prev.includes(val) ? prev.filter((c) => c !== val) : [...prev, val]));
  };

  const handleSubmit = async () => {
    if (!assunto.trim()) {
      toast.warning('Informe o assunto da aula.');
      return;
    }
    if (!laboratorio || !horario || !dataStr) {
      toast.warning('Selecione data, horário e laboratório.');
      return;
    }
    if (cursos.length === 0) {
      toast.warning('Selecione pelo menos 1 curso.');
      return;
    }

    setSalvando(true);
    try {
      const [iniStr, fimStr] = horario.split('-');
      const [hI, mI] = (iniStr || '07:00').split(':').map(Number);
      const [hF, mF] = (fimStr || '09:10').split(':').map(Number);
      const base = dayjs(dataStr).startOf('day');
      const dtIni = base.hour(hI).minute(mI).second(0).toISOString();
      const dtFim = base.hour(hF).minute(mF).second(0).toISOString();

      const { data: nova, error } = await supabase
        .from('aulas')
        .insert([
          {
            assunto: assunto.trim(),
            tipo_atividade: tipo,
            laboratorio,
            horario_slot: horario,
            data_inicio: dtIni,
            data_fim: dtFim,
            status: isCoordenador ? 'aprovada' : 'pendente',
            is_revisao: tipo === 'revisao',
            is_prova: tipo === 'prova',
            proposto_por_uid: userInfo?.uid || null,
            proposto_por_nome: userInfo?.name || userInfo?.email || null,
          },
        ])
        .select('id')
        .single();

      if (error) {
        if (error.code === '23505' || error.message?.includes('duplicate key')) {
          toast.error('Conflito: já existe aula ou proposta para este laboratório, data e horário.');
          return;
        }
        throw error;
      }

      if (nova?.id && cursos.length > 0) {
        await supabase.from('aula_cursos').insert(cursos.map((curso) => ({ aula_id: nova.id, curso })));
      }

      toast.success(isCoordenador ? 'Aula agendada!' : 'Proposta enviada para aprovação!');
      onSuccess?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.message || 'Não foi possível agendar.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <FlashOnIcon color="primary" /> Marcação Rápida (Quick-Book)
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ mt: 0.5 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField
              type="date"
              size="small"
              label="Data"
              value={dataStr}
              onChange={(e) => setDataStr(e.target.value)}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Horário</InputLabel>
              <Select value={horario} label="Horário" onChange={(e) => setHorario(e.target.value)}>
                {blocosStatus.map((b) => (
                  <MenuItem key={b.value} value={b.value} disabled={b.ocupado}>
                    {b.label}{b.ocupado ? ' (Ocupado)' : ''}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>

          {laboratorio && dataStr && !algumLivre && (
            <Alert severity="warning">
              Todos os horários deste laboratório já estão ocupados nesta data.
            </Alert>
          )}

          <FormControl size="small" fullWidth>
            <InputLabel>Laboratório</InputLabel>
            <Select value={laboratorio} label="Laboratório" onChange={(e) => setLaboratorio(e.target.value)}>
              {(labsAtivos || []).map((l) => (
                <MenuItem key={l.id || l.name} value={l.name}>
                  {l.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            autoFocus
            fullWidth
            size="small"
            label="Assunto da Aula *"
            placeholder="Ex.: Anatomia do Sistema Cardiovascular"
            value={assunto}
            onChange={(e) => setAssunto(e.target.value)}
          />

          <Box>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Tipo de Atividade
            </Typography>
            <Stack direction="row" spacing={1}>
              {[
                { id: 'aula', label: '🎓 Aula' },
                { id: 'revisao', label: '📖 Revisão' },
                { id: 'prova', label: '📝 Prova' },
              ].map((op) => (
                <Chip
                  key={op.id}
                  label={op.label}
                  color={tipo === op.id ? 'primary' : 'default'}
                  variant={tipo === op.id ? 'filled' : 'outlined'}
                  onClick={() => setTipo(op.id)}
                />
              ))}
            </Stack>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
              Curso(s) *
            </Typography>
            <Box display="flex" flexWrap="wrap" gap={0.75}>
              {LISTA_CURSOS.map((c) => (
                <Chip
                  key={c.value}
                  size="small"
                  label={c.label}
                  color={cursos.includes(c.value) ? 'info' : 'default'}
                  variant={cursos.includes(c.value) ? 'filled' : 'outlined'}
                  onClick={() => toggleCurso(c.value)}
                />
              ))}
            </Box>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 3, py: 1.5 }}>
        <Button
          size="small"
          onClick={() => {
            onClose?.();
            onOpenFullForm?.({
              dataStr,
              laboratorio,
              horario,
              tipo,
              assunto,
              cursos,
            });
          }}
        >
          Mais opções...
        </Button>
        <Stack direction="row" spacing={1}>
          <Button onClick={onClose} disabled={salvando}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={handleSubmit}
            disabled={salvando || !algumLivre || horarioSelecionadoOcupado}
            startIcon={salvando ? <CircularProgress size={16} color="inherit" /> : <FlashOnIcon />}
          >
            {isCoordenador ? 'Agendar Agora' : 'Propor Agora'}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
