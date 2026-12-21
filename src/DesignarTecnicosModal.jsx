import React, { useState, useEffect, useCallback } from 'react';
import {
    Dialog, DialogTitle, DialogContent, DialogActions, Button,
    Checkbox, FormControlLabel, FormGroup, CircularProgress, Box, Typography,
    Alert, IconButton, FormControl, InputLabel, Select, MenuItem, Divider,
    useMediaQuery, useTheme
} from '@mui/material';

import ClearIcon from '@mui/icons-material/Clear';
import { supabase } from './supabaseConfig';
import PropTypes from 'prop-types';

function DesignarTecnicosModal({ open, onClose, aula, setSnackBar }) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [tecnicosDisponiveis, setTecnicosDisponiveis] = useState([]);
    const [selectedTecnicos, setSelectedTecnicos] = useState([]);
    const [grupos, setGrupos] = useState([]);
    const [tecnicosFrequencia, setTecnicosFrequencia] = useState({});
    const [cargaSemana, setCargaSemana] = useState({});
    const [conflitosHorario, setConflitosHorario] = useState({});

    const fetchData = useCallback(async () => {
        if (!open) return;
        setLoading(true);
        setError('');
        try {
            const { data: tecnicosData } = await supabase.from('users').select('*').eq('role', 'tecnico');
            const tecnicosList = (tecnicosData || []).map(u => ({ id: u.uid, ...u }));
            setTecnicosDisponiveis(tecnicosList);

            const labAlvo = aula?.laboratorioSelecionado || aula?.laboratorio;
            const dataRef = aula?.dataInicio || aula?.data_inicio || aula?.start;
            if (labAlvo) {
                const { data: aulasLab } = await supabase.from('aulas').select('tecnicos').eq('laboratorio', labAlvo);
                const freq = {};
                (aulasLab || []).forEach(d => {
                    if (Array.isArray(d.tecnicos)) {
                        d.tecnicos.forEach(tId => {
                            freq[tId] = (freq[tId] || 0) + 1;
                        });
                    }
                });
                setTecnicosFrequencia(freq);
            }

            // Q25: Carga semanal e conflito no mesmo horário
            if (dataRef) {
                const dt = new Date(dataRef);
                const inicioSem = new Date(dt);
                inicioSem.setDate(dt.getDate() - dt.getDay());
                inicioSem.setHours(0, 0, 0, 0);
                const fimSem = new Date(inicioSem);
                fimSem.setDate(inicioSem.getDate() + 6);
                fimSem.setHours(23, 59, 59, 999);

                const { data: aulasSem } = await supabase
                    .from('aulas')
                    .select('id, data_inicio, horario_slot, tecnicos, aula_tecnicos(tecnico_uid)')
                    .eq('status', 'aprovada')
                    .gte('data_inicio', inicioSem.toISOString())
                    .lte('data_inicio', fimSem.toISOString());

                const carga = {};
                const conflitos = {};
                const diaAlvo = dt.toISOString().slice(0, 10);
                const slotAlvo = aula?.horarioSlotString || aula?.horario_slot || '';

                (aulasSem || []).forEach((a) => {
                    if (String(a.id) === String(aula?.id)) return;
                    const uids = new Set([
                        ...(Array.isArray(a.tecnicos) ? a.tecnicos : []),
                        ...(Array.isArray(a.aula_tecnicos) ? a.aula_tecnicos.map((t) => t.tecnico_uid) : []),
                    ]);
                    const diaItem = a.data_inicio ? String(a.data_inicio).slice(0, 10) : '';
                    const mesmoHorario = diaItem === diaAlvo && slotAlvo && a.horario_slot === slotAlvo;

                    uids.forEach((uid) => {
                        carga[uid] = (carga[uid] || 0) + 1;
                        if (mesmoHorario) conflitos[uid] = true;
                    });
                });
                setCargaSemana(carga);
                setConflitosHorario(conflitos);
            } else {
                setCargaSemana({});
                setConflitosHorario({});
            }

            setGrupos([]);

            if (aula && Array.isArray(aula.tecnicos)) {
                setSelectedTecnicos(aula.tecnicos);
            } else {
                setSelectedTecnicos([]);
            }
        } catch (err) {
            console.error("Erro ao buscar dados:", err);
            setError('Falha ao carregar dados.');
        } finally {
            setLoading(false);
        }
    }, [open, aula]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleToggleTecnico = (tecnicoId) => {
        setSelectedTecnicos(prev =>
            prev.includes(tecnicoId) ? prev.filter(id => id !== tecnicoId) : [...prev, tecnicoId]
        );
    };

    const handleApplyGrupo = (event) => {
        const grupoId = event.target.value;
        if (!grupoId) {
            setSelectedTecnicos(aula.tecnicos || []);
            return;
        }
        const grupoSelecionado = grupos.find(g => g.id === grupoId);
        if (grupoSelecionado) {
            const membrosUids = grupoSelecionado.membros.map(m => m.uid);
            setSelectedTecnicos(membrosUids);
        }
    };

    const handleConfirmarDesignacao = async () => {
        if (!aula || !aula.id) return;
        setLoading(true);
        const tecnicosOriginais = new Set(aula.tecnicos || []);
        const tecnicosNovosSelecionados = new Set(selectedTecnicos);
        const idsParaNotificar = [...tecnicosNovosSelecionados].filter(id => !tecnicosOriginais.has(id));

        const tecnicosInfoParaSalvar = selectedTecnicos.map(uid => {
            const tecnico = tecnicosDisponiveis.find(t => t.id === uid);
            if (!tecnico) return null;
            return { uid: tecnico.id, name: tecnico.name };
        }).filter(Boolean);

        try {
            const { error: updateErr } = await supabase
                .from('aulas')
                .update({ tecnicos: selectedTecnicos })
                .eq('id', aula.id);

            if (updateErr) throw updateErr;

            if (idsParaNotificar.length > 0) {
                // Notificar via Web Push
                fetch('/api/send-push-notification', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ uids: idsParaNotificar, title: 'Nova Designação', body: `Você foi designado para a aula: ${aula.title || aula.assunto}.`, link: '/minhas-designacoes' }),
                }).catch(err => console.error('Erro no push:', err));

                // Registrar notificações In-App no Supabase para os técnicos adicionados
                const registrosNotificacao = idsParaNotificar.map(uid => ({
                    destinatario_uid: uid,
                    tipo: 'designacao_tecnico',
                    titulo: '🔬 Você foi designado para uma aula',
                    corpo: `${aula.title || aula.assunto || 'Aula'} em ${aula.laboratorioSelecionado || aula.laboratorio || 'Laboratório'}`,
                    aula_id: aula.id
                }));
                await supabase.from('notificacoes').insert(registrosNotificacao);
            }

            if(setSnackBar) setSnackBar({ open: true, message: 'Técnico(s) designado(s) com sucesso!', severity: 'success' });
            onClose(true);
        } catch (err) {
            console.error("Erro ao designar técnico:", err);
            setError('Ocorreu um erro ao salvar as alterações.');
        } finally {
            setLoading(false);
        }
    };

    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    return (
        <Dialog open={open} onClose={() => onClose(false)} fullScreen={isMobile} fullWidth maxWidth="sm">

            <DialogTitle>
                Designar/Alterar Técnico(s)
                <IconButton aria-label="close" onClick={() => onClose(false)} sx={{position:'absolute',right:8,top:8}}>
                    <ClearIcon/>
                </IconButton>
            </DialogTitle>
            <DialogContent dividers>
                <Typography variant="body2" color="text.secondary" gutterBottom>Aula: {aula?.title}</Typography>
                <FormControl fullWidth variant="outlined" sx={{ my: 2 }}>
                    <InputLabel id="grupo-select-label">Aplicar Grupo</InputLabel>
                    <Select labelId="grupo-select-label" label="Aplicar Grupo" onChange={handleApplyGrupo} defaultValue="">
                        <MenuItem value=""><em>Nenhum / Limpar</em></MenuItem>
                        {grupos.map(grupo => (<MenuItem key={grupo.id} value={grupo.id}>{grupo.nome}</MenuItem>))}
                    </Select>
                </FormControl>
                <Divider sx={{ mb: 1 }}/>
                {loading ? <Box sx={{ display: 'flex', justifyContent: 'center', my: 2 }}><CircularProgress /></Box> :
                 error ? <Alert severity="error">{error}</Alert> :
                 <FormGroup>
                    {tecnicosDisponiveis.map(tecnico => {
                        const freq = tecnicosFrequencia[tecnico.id] || 0;
                        const carga = cargaSemana[tecnico.id] || 0;
                        const emConflito = Boolean(conflitosHorario[tecnico.id]);
                        return (
                            <Box key={tecnico.id} display="flex" alignItems="center" justifyContent="space-between" gap={1} flexWrap="wrap">
                                <FormControlLabel
                                    control={
                                        <Checkbox checked={selectedTecnicos.includes(tecnico.id)} onChange={() => handleToggleTecnico(tecnico.id)} />
                                    }
                                    label={tecnico.name || tecnico.email}
                                />
                                <Box display="flex" alignItems="center" gap={0.75}>
                                    {emConflito && (
                                        <Typography variant="caption" sx={{ bgcolor: 'error.main', color: '#fff', px: 1, py: 0.3, borderRadius: 1, fontWeight: 'bold' }}>
                                            ⚠️ Conflito no horário
                                        </Typography>
                                    )}
                                    {carga > 0 && (
                                        <Typography variant="caption" sx={{ bgcolor: 'action.hover', px: 1, py: 0.3, borderRadius: 1, color: 'text.secondary' }}>
                                            📅 {carga} na semana
                                        </Typography>
                                    )}
                                    {freq > 0 && (
                                        <Typography variant="caption" sx={{ bgcolor: 'action.hover', px: 1, py: 0.3, borderRadius: 1, color: 'primary.main', fontWeight: 'bold' }}>
                                            ⭐ Sugerido ({freq}x)
                                        </Typography>
                                    )}
                                </Box>
                            </Box>
                        );
                    })}
                </FormGroup>
                }
            </DialogContent>
            <DialogActions>
                <Button onClick={() => onClose(false)} disabled={loading}>Cancelar</Button>
                <Button onClick={handleConfirmarDesignacao} variant="contained" disabled={loading}>
                    {loading ? <CircularProgress size={24} /> : "Confirmar"}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

DesignarTecnicosModal.propTypes = {
    open: PropTypes.bool.isRequired,
    onClose: PropTypes.func.isRequired,
    aula: PropTypes.object,
    setSnackBar: PropTypes.func.isRequired,
};

export default DesignarTecnicosModal;