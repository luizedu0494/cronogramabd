import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    Container, Typography, Box, Paper, Grid, CircularProgress, Button,
    Snackbar, Alert, FormControl, InputLabel, Select, MenuItem, Tooltip,
    Divider, Card, CardContent, CardActions, Chip, Tabs, Tab, Badge,
    TextField, InputAdornment, Collapse, Fade, Dialog, DialogTitle,
    DialogContent, DialogContentText, DialogActions, Checkbox
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import ClearIcon from '@mui/icons-material/Clear';
import SearchIcon from '@mui/icons-material/Search';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import FilterListIcon from '@mui/icons-material/FilterList';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import PlaylistAddCheckIcon from '@mui/icons-material/PlaylistAddCheck';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import { supabase } from '../../supabaseConfig';
import useFiltroPersistido from '../../hooks/useFiltroPersistido';
import EmptyState from '../../components/EmptyState';
import { LISTA_CURSOS } from '../../constants/cursos';
import { autoRejeitarPendentesConflitantes } from '../../utils/conflitoUtils';
import { agruparAulasPorGrupo } from '../../utils/agruparAulasGrupo';
import useAtalhos from '../../hooks/useAtalhos';
import { toast } from 'sonner';

dayjs.locale('pt-br');

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: i, label: dayjs().month(i).format('MMMM') }));
const YEARS  = Array.from({ length: 5  }, (_, i) => dayjs().year() - 2 + i);

// ─── Card de Aula ─────────────────────────────────────────────────────────────
function AulaCard({ aula, onAction, processando, isSelected, onClick, temConflito, isCheckable, isChecked, onToggleCheck }) {
    const formatarCursos = (cursosInput) => {
        if (!cursosInput) return [];
        let lista = [];
        if (Array.isArray(cursosInput)) {
            lista = cursosInput;
        } else if (typeof cursosInput === 'string') {
            try {
                const parsed = JSON.parse(cursosInput);
                if (Array.isArray(parsed)) lista = parsed;
                else lista = [cursosInput];
            } catch {
                lista = cursosInput.split(',').map(s => s.trim());
            }
        }
        return lista.map(v => {
            if (!v) return '';
            const doConst = LISTA_CURSOS.find(c => c.value === String(v).toLowerCase() || c.label.toLowerCase() === String(v).toLowerCase());
            if (doConst) return doConst.label;
            // Se for chave crua como "medicina", capitalizar bonitinho
            return String(v).charAt(0).toUpperCase() + String(v).slice(1);
        }).filter(Boolean);
    };

    const cursosArray = useMemo(() => formatarCursos(aula.cursos), [aula.cursos]);
    const cursosLabel = useMemo(() => cursosArray.length ? cursosArray.join(', ') : '—', [cursosArray]);

    const dataFormatada = useMemo(() => {
        try { return dayjs(aula.data_inicio || aula.dataInicio).format('ddd, DD/MM/YYYY [às] HH:mm'); }
        catch { return '—'; }
    }, [aula.data_inicio, aula.dataInicio]);

    const borderLeftColor = 
        temConflito ? '#ef4444' :
        aula.isRevisao || aula.is_revisao ? '#a855f7' :
        aula.isProva || aula.is_prova   ? '#f59e0b' :
        aula.status === 'aprovada'  ? '#22c55e' :
        aula.status === 'rejeitada' ? '#dc2626' : '#1E7EC8';

    return (
        <Paper 
            data-aula-id={aula.id}
            elevation={isSelected ? 4 : 1}
            onClick={onClick}
            sx={{
                mb: 2, 
                p: 2.5,
                cursor: 'pointer', 
                border: '1px solid',
                borderColor: isSelected ? 'primary.main' : 'divider',
                borderLeft: `6px solid ${borderLeftColor}`,
                borderRadius: 2.5,
                bgcolor: isSelected ? 'action.selected' : 'background.paper',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                boxShadow: isSelected ? '0 8px 24px rgba(30,126,200,0.18)' : '0 2px 8px rgba(0,0,0,0.04)',
                '&:hover': { 
                    transform: 'translateY(-2px)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)'
                }
            }}
        >
            <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={1.5} flexWrap="wrap" gap={1}>
                <Box display="flex" alignItems="center" gap={1.5}>
                    {isCheckable && (
                        <Checkbox
                            size="medium"
                            checked={isChecked}
                            onChange={(e) => { e.stopPropagation(); onToggleCheck(aula.id); }}
                            onClick={(e) => e.stopPropagation()}
                            inputProps={{ 'aria-label': `Selecionar solicitação ${aula.assunto}` }}
                            sx={{ p: 0.5 }}
                        />
                    )}
                    <Typography variant="h6" fontWeight="bold" lineHeight={1.2} color="text.primary">
                        {aula.assunto || 'Sem Assunto'}
                    </Typography>
                </Box>
                <Chip
                    label={aula.status === 'pendente' ? (temConflito ? '⚠️ Conflito de Horário' : '⏳ Pendente') : aula.status === 'aprovada' ? '✅ Aprovada' : '❌ Rejeitada'}
                    color={aula.status === 'pendente' ? (temConflito ? 'error' : 'warning') : aula.status === 'aprovada' ? 'success' : 'error'}
                    size="small"
                    sx={{ fontWeight: 700, px: 1, py: 0.5, borderRadius: 1.5, height: 28 }}
                />
            </Box>
            <Typography color="text.secondary" variant="body2" sx={{ fontWeight: 500, mb: 1 }}>
                🏛️ <strong>{(aula.laboratorios?.length > 1) ? aula.laboratorios.join(' + ') : (aula.laboratorio || aula.laboratorioSelecionado || '—')}</strong> &nbsp;|&nbsp; 🎓 {cursosLabel}
            </Typography>
            <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                    📅 {dataFormatada} &nbsp;•&nbsp; 👤 {aula.proposto_por_nome || aula.propostoPorNome || 'N/A'}
                </Typography>
                {aula.status === 'pendente' && onAction && (
                    <Box display="flex" gap={1} onClick={(e) => e.stopPropagation()}>
                        <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            disabled={processando === aula.id}
                            onClick={(e) => { e.stopPropagation(); onAction(aula, 'rejeitada'); }}
                            sx={{ minWidth: 32, px: 1, py: 0.2, fontSize: '0.72rem', height: 26 }}
                        >
                            Rejeitar
                        </Button>
                        <Button
                            size="small"
                            variant="contained"
                            color="success"
                            disabled={processando === aula.id}
                            onClick={(e) => { e.stopPropagation(); onAction(aula, 'aprovada'); }}
                            sx={{ minWidth: 32, px: 1, py: 0.2, fontSize: '0.72rem', height: 26 }}
                        >
                            Aprovar
                        </Button>
                    </Box>
                )}
            </Box>
        </Paper>
    );
}

// ─── Componente Principal ─────────────────────────────────────────────────────
function GerenciarAprovacoes() {
    const [pendentesGlobal, setPendentesGlobal] = useState([]);
    const [aulasDoMes, setAulasDoMes]           = useState([]);
    const [loadingPendentes, setLoadingPendentes] = useState(true);
    const [loadingMes, setLoadingMes]             = useState(true);
    const [aulaSelecionada, setAulaSelecionada] = useState(null);

    const [processando, setProcessando] = useState(null);

    const [selectedIds, setSelectedIds]         = useState([]);
    const [loadingBatch, setLoadingBatch]       = useState(false);

    // Mapeia propostas que possuem conflito de horário com aulas aprovadas
    const conflitosMap = useMemo(() => {
        const mapa = {};
        pendentesGlobal.forEach(p => {
            const pStart = p.data_inicio || p.dataInicio;
            const pLab = p.laboratorio || p.laboratorioSelecionado;
            if (!pStart || !pLab) return;
            const dateStr = dayjs(pStart).format('YYYY-MM-DD');
            const hSlots = Array.isArray(p.horario_slot || p.horarioSlotString) ? (p.horario_slot || p.horarioSlotString) : [(p.horario_slot || p.horarioSlotString)];

            const temConflito = aulasDoMes.some(aprov => {
                if (aprov.status !== 'aprovada') return false;
                const aStart = aprov.data_inicio || aprov.dataInicio;
                const aLab = aprov.laboratorio || aprov.laboratorioSelecionado;
                const aDate = dayjs(aStart).format('YYYY-MM-DD');
                if (aDate !== dateStr) return false;
                if (aLab !== pLab) return false;
                const aSlots = Array.isArray(aprov.horario_slot || aprov.horarioSlotString) ? (aprov.horario_slot || aprov.horarioSlotString) : [(aprov.horario_slot || aprov.horarioSlotString)];
                return hSlots.some(h => aSlots.includes(h));
            });

            if (temConflito) mapa[p.id] = true;
        });
        return mapa;
    }, [pendentesGlobal, aulasDoMes]);

    const toggleSelectId = useCallback((id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    }, []);

    const handleSelectTodasSemConflito = () => {
        const semConflito = pendentesGlobal.filter(p => !conflitosMap[p.id]).map(p => p.id);
        setSelectedIds(semConflito);
    };

    const handleAprovarEmLote = async () => {
        if (selectedIds.length === 0 || loadingBatch) return;
        setLoadingBatch(true);
        const idsParaAprovar = [...selectedIds];
        try {
            await supabase.from('aulas').update({ status: 'aprovada', updated_at: new Date().toISOString() }).in('id', idsParaAprovar);

            // Atualização Otimista Imediata da UI Local
            setPendentesGlobal(prev => prev.filter(p => !idsParaAprovar.includes(p.id)));
            setSelectedIds([]);

            setSnackbar({
                open: true,
                severity: 'success',
                message: `✅ ${idsParaAprovar.length} proposta(s) aprovada(s) em lote!`
            });
            fetchPendentes();
        } catch (err) {
            console.error('Erro na aprovação em lote:', err);
            setSnackbar({ open: true, severity: 'error', message: 'Erro ao aprovar em lote.' });
        } finally {
            setLoadingBatch(false);
        }
    };

    const handleRejeitarEmLote = async () => {
        if (selectedIds.length === 0 || loadingBatch) return;
        setLoadingBatch(true);
        const idsParaRejeitar = [...selectedIds];
        try {
            await supabase.from('aulas').update({ 
                status: 'rejeitada', 
                observacoes: '[MOTIVO REJEIÇÃO]: Rejeitada em lote pelo gestor.',
                updated_at: new Date().toISOString() 
            }).in('id', idsParaRejeitar);

            // Atualização Otimista Imediata da UI Local
            setPendentesGlobal(prev => prev.filter(p => !idsParaRejeitar.includes(p.id)));
            setSelectedIds([]);

            setSnackbar({
                open: true,
                severity: 'warning',
                message: `❌ ${idsParaRejeitar.length} proposta(s) rejeitada(s) em lote.`
            });
            fetchPendentes();
        } catch (err) {
            console.error('Erro na rejeição em lote:', err);
            setSnackbar({ open: true, severity: 'error', message: 'Erro ao rejeitar em lote.' });
        } finally {
            setLoadingBatch(false);
        }
    };

    // Confirmação antes de aprovar/rejeitar + Motivo de rejeição
    const [confirmDialog, setConfirmDialog] = useState({ open: false, aula: null, acao: null });
    const [motivoRejeicao, setMotivoRejeicao] = useState('');
    const [motivoErro, setMotivoErro] = useState(false);

    const [currentTab, setCurrentTab] = useFiltroPersistido('aprovacoes_tab', 'pendente');
    const [busca, setBusca]           = useFiltroPersistido('aprovacoes_busca', '');
    const [filtrosVisiveis, setFiltrosVisiveis] = useState(false);

    const now = dayjs();
    const [selectedMonth, setSelectedMonth] = useFiltroPersistido('aprovacoes_mes', now.month());
    const [selectedYear,  setSelectedYear]  = useFiltroPersistido('aprovacoes_ano', now.year());

    const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

    // ── Pendentes: query Supabase ───────────────────────────────────────────
    const fetchPendentes = useCallback(async () => {
        setLoadingPendentes(true);
        try {
            const { data, error } = await supabase
                .from('aulas')
                .select('*, aula_cursos(curso)')
                .eq('status', 'pendente')
                .order('created_at', { ascending: true });

            if (error) throw error;
            const mapeadas = (data || []).map(a => {
                const cursosRel = Array.isArray(a.aula_cursos) ? a.aula_cursos.map(ac => ac.curso) : [];
                const cursosFinal = (a.cursos && a.cursos.length) ? a.cursos : cursosRel;
                return {
                    ...a,
                    cursos: cursosFinal,
                    laboratorioSelecionado: a.laboratorio,
                    horarioSlotString: a.horario_slot,
                    propostoPorNome: a.proposto_por_nome
                };
            });
            setPendentesGlobal(agruparAulasPorGrupo(mapeadas));
        } catch (err) {
            console.error(err);
        } finally {
            setLoadingPendentes(false);
        }
    }, []);

    useEffect(() => {
        fetchPendentes();
        const channel = supabase
            .channel('public:aulas')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'aulas' }, () => {
                fetchPendentes();
            })
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [fetchPendentes]);

    // ── Aprovadas/Rejeitadas: filtradas por mês/ano ───────────────────────
    useEffect(() => {
        const fetchMes = async () => {
            setLoadingMes(true);
            try {
                const start = dayjs().year(selectedYear).month(selectedMonth).startOf('month').toISOString();
                const end   = dayjs().year(selectedYear).month(selectedMonth).endOf('month').toISOString();
                const { data, error } = await supabase
                    .from('aulas')
                    .select('*, aula_cursos(curso)')
                    .gte('data_inicio', start)
                    .lte('data_inicio', end)
                    .in('status', ['aprovada', 'rejeitada'])
                    .order('data_inicio', { ascending: true });

                if (error) throw error;
                setAulasDoMes((data || []).map(a => {
                    const cursosRel = Array.isArray(a.aula_cursos) ? a.aula_cursos.map(ac => ac.curso) : [];
                    const cursosFinal = (a.cursos && a.cursos.length) ? a.cursos : cursosRel;
                    return {
                        ...a,
                        cursos: cursosFinal,
                        laboratorioSelecionado: a.laboratorio,
                        horarioSlotString: a.horario_slot,
                        propostoPorNome: a.proposto_por_nome
                    };
                }));
            } catch (err) {
                console.error(err);
            } finally {
                setLoadingMes(false);
            }
        };
        fetchMes();
    }, [selectedMonth, selectedYear]);


    // Seleciona automaticamente o primeiro item ao mudar a lista
    const listaAtiva = useMemo(() => {
        const base = currentTab === 'pendente'
            ? pendentesGlobal
            : aulasDoMes.filter(a => a.status === currentTab);
        if (!busca.trim()) return base;
        const b = busca.toLowerCase();
        return base.filter(a =>
            a.assunto?.toLowerCase().includes(b) ||
            (a.propostoPorNome || a.professorNome || '').toLowerCase().includes(b) ||
            a.laboratorioSelecionado?.toLowerCase().includes(b)
        );
    }, [currentTab, pendentesGlobal, aulasDoMes, busca]);

    const [atalhosAprovOpen, setAtalhosAprovOpen] = useState(false);
    const [outrasAulasDia, setOutrasAulasDia] = useState([]);

    useEffect(() => {
        const lab = aulaSelecionada?.laboratorioSelecionado || aulaSelecionada?.laboratorio;
        const dtRaw = aulaSelecionada?.dataInicio?.toDate
            ? aulaSelecionada.dataInicio.toDate()
            : (aulaSelecionada?.dataInicio || aulaSelecionada?.data_inicio);
        if (!lab || !dtRaw) {
            setOutrasAulasDia([]);
            return;
        }
        let ativo = true;
        const d = dayjs(dtRaw);
        supabase
            .from('aulas')
            .select('id, assunto, horario_slot, data_inicio')
            .eq('status', 'aprovada')
            .eq('laboratorio', lab)
            .gte('data_inicio', d.startOf('day').toISOString())
            .lte('data_inicio', d.endOf('day').toISOString())
            .order('data_inicio', { ascending: true })
            .then(({ data }) => {
                if (ativo) setOutrasAulasDia((data || []).filter((x) => x.id !== aulaSelecionada?.id));
            });
        return () => { ativo = false; };
    }, [aulaSelecionada]);
    const scrollToAula = (id) => {
        if (!id) return;
        requestAnimationFrame(() => {
            document.querySelector(`[data-aula-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
    };

    useAtalhos({
        j: () => {
            if (listaAtiva.length === 0) return;
            const idx = listaAtiva.findIndex(a => a.id === aulaSelecionada?.id);
            const next = listaAtiva[Math.min(idx + 1, listaAtiva.length - 1)];
            if (next) {
                setAulaSelecionada(next);
                scrollToAula(next.id);
            }
        },
        k: () => {
            if (listaAtiva.length === 0) return;
            const idx = listaAtiva.findIndex(a => a.id === aulaSelecionada?.id);
            const prev = listaAtiva[Math.max(idx - 1, 0)];
            if (prev) {
                setAulaSelecionada(prev);
                scrollToAula(prev.id);
            }
        },
        a: () => {
            if (currentTab === 'pendente' && aulaSelecionada) handleActionClick(aulaSelecionada, 'aprovada');
        },
        r: () => {
            if (currentTab === 'pendente' && aulaSelecionada) handleActionClick(aulaSelecionada, 'rejeitada');
        },
        '?': () => setAtalhosAprovOpen(prev => !prev),
    });

    useEffect(() => {
        if (listaAtiva.length > 0) {
            if (!aulaSelecionada || !listaAtiva.some(a => a.id === aulaSelecionada.id)) {
                setAulaSelecionada(listaAtiva[0]);
            }
        } else {
            setAulaSelecionada(null);
        }
    }, [listaAtiva]);

    const handleActionClick = (aula, acao) => {
        setMotivoRejeicao('');
        setMotivoErro(false);
        setConfirmDialog({ open: true, aula, acao });
    };

    const handleConfirmarAcao = async () => {
        const { aula, acao } = confirmDialog;
        if (acao === 'rejeitada' && !motivoRejeicao.trim()) {
            setMotivoErro(true);
            return;
        }

        setConfirmDialog({ open: false, aula: null, acao: null });
        setProcessando(aula.id);

        // Atualização Otimista Imediata da UI Local e avanço de foco
        if (currentTab === 'pendente') {
            const idxAtual = listaAtiva.findIndex(p => p.id === aula.id);
            const restante = listaAtiva.filter(p => p.id !== aula.id);
            setPendentesGlobal(prev => prev.filter(p => p.id !== aula.id));
            const proximo = restante[Math.min(idxAtual, restante.length - 1)] || null;
            setAulaSelecionada(proximo);
        }

        try {
            const updatePayload = { status: acao, updated_at: new Date().toISOString() };
            if (acao === 'rejeitada') {
                updatePayload.observacoes = aula.observacoes
                    ? `${aula.observacoes}\n[MOTIVO REJEIÇÃO]: ${motivoRejeicao.trim()}`
                    : `[MOTIVO REJEIÇÃO]: ${motivoRejeicao.trim()}`;
            }

            const idsGrupo = (aula.grupoIds && aula.grupoIds.length > 0) ? aula.grupoIds : [aula.id];
            await supabase.from('aulas').update(updatePayload).in('id', idsGrupo);

            if (acao === 'aprovada') {
                const labsParaChecar = (aula.laboratorios && aula.laboratorios.length > 0)
                    ? aula.laboratorios
                    : [aula.laboratorioSelecionado];
                for (const labItem of labsParaChecar) {
                    await autoRejeitarPendentesConflitantes({
                        laboratorioSelecionado: labItem,
                        dataInicio: aula.dataInicio,
                        dataFim: aula.dataFim,
                        horarioSlotString: aula.horarioSlotString,
                        assuntoAgendamento: aula.assunto,
                        idAgendamentoIgnorar: aula.id,
                    });
                }
            }
            if (acao === 'aprovada') {
                toast.success(`Aula "${aula.assunto}" aprovada!`, {
                    duration: 15000,
                    action: {
                        label: 'Desfazer',
                        onClick: async () => {
                            try {
                                await supabase
                                    .from('aulas')
                                    .update({ status: 'pendente', updated_at: new Date().toISOString() })
                                    .in('id', idsGrupo);
                                for (const idItem of idsGrupo) {
                                    await supabase.rpc('cancelar_notificacao_pendente', { p_aula_id: idItem }).catch(() => {});
                                }
                                toast.info('Aprovação desfeita.');
                                fetchPendentes();
                            } catch {
                                toast.error('Não foi possível desfazer a aprovação.');
                            }
                        },
                    },
                });
            } else {
                setSnackbar({
                    open: true,
                    severity: 'success',
                    message: `❌ Aula "${aula.assunto}" rejeitada.`
                });
            }
            fetchPendentes();
        } catch (err) {
            console.error(err);
            fetchPendentes(); // Restaurar se falhou
            setSnackbar({ open: true, severity: 'error', message: 'Erro ao atualizar. Tente novamente.' });
        } finally {
            setProcessando(null);
        }
    };

    const isLoading = currentTab === 'pendente' ? loadingPendentes : loadingMes;

    return (
        <Container maxWidth="xl">
            <Typography variant="h4" component="h1" gutterBottom align="center"
                sx={{ mb: 2, mt: 4, color: '#1E7EC8', fontWeight: 'bold' }}>
                Gerenciar Aprovações de Aulas
            </Typography>

            {/* Banner de alerta quando há pendentes */}
            <Fade in={pendentesGlobal.length > 0}>
                <Paper elevation={0} sx={{
                    mb: 3, p: 2, display: 'flex', alignItems: 'center', gap: 2,
                    bgcolor: 'warning.light', borderRadius: 2,
                    border: '1px solid', borderColor: 'warning.main'
                }}>
                    <WarningAmberIcon color="warning" />
                    <Typography variant="body1" fontWeight="bold" color="warning.dark">
                        {pendentesGlobal.length} proposta{pendentesGlobal.length !== 1 ? 's' : ''} aguardando sua aprovação
                    </Typography>
                    <Button size="small" variant="contained" color="warning"
                        onClick={() => setCurrentTab('pendente')} sx={{ ml: 'auto' }}>
                        Ver pendentes
                    </Button>
                </Paper>
            </Fade>

            {/* Tabs */}
            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                <Tabs value={currentTab} onChange={(_, v) => setCurrentTab(v)} centered>
                    <Tab
                        value="pendente"
                        label={
                            <Badge badgeContent={pendentesGlobal.length} color="error" max={99}>
                                <Box sx={{ pr: pendentesGlobal.length > 0 ? 2 : 0 }}>Pendentes</Box>
                            </Badge>
                        }
                    />
                    <Tab label="Aprovadas" value="aprovada" />
                    <Tab label="Rejeitadas" value="rejeitada" />
                </Tabs>
            </Box>

            {/* Controles */}
            <Paper elevation={1} sx={{ p: 2, mb: 3, borderRadius: 2 }}>
                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                    <TextField
                        size="small" placeholder="Buscar por assunto, técnico ou laboratório..."
                        value={busca} onChange={e => setBusca(e.target.value)}
                        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
                        sx={{ flex: 1, minWidth: 220 }}
                    />

                    {currentTab === 'pendente' && (
                        <Box display="flex" gap={1} flexWrap="wrap">
                            <Button
                                size="small"
                                variant="outlined"
                                color="primary"
                                startIcon={<PlaylistAddCheckIcon />}
                                onClick={handleSelectTodasSemConflito}
                            >
                                Selecionar sem conflito
                            </Button>
                            {selectedIds.length > 0 && (
                                <>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        color="error"
                                        startIcon={<CancelIcon />}
                                        onClick={handleRejeitarEmLote}
                                        disabled={loadingBatch}
                                    >
                                        {loadingBatch ? 'Processando...' : `Rejeitar (${selectedIds.length})`}
                                    </Button>
                                    <Button
                                        size="small"
                                        variant="contained"
                                        color="success"
                                        startIcon={<CheckCircleIcon />}
                                        onClick={handleAprovarEmLote}
                                        disabled={loadingBatch}
                                    >
                                        {loadingBatch ? 'Processando...' : `Aprovar (${selectedIds.length})`}
                                    </Button>
                                </>
                            )}
                        </Box>
                    )}

                    {currentTab !== 'pendente' && (
                        <>
                            <Button variant={filtrosVisiveis ? 'contained' : 'outlined'} size="small"
                                startIcon={<FilterListIcon />} onClick={() => setFiltrosVisiveis(v => !v)}>
                                Período
                            </Button>
                            <Collapse in={filtrosVisiveis} orientation="horizontal">
                                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                                    <FormControl sx={{ minWidth: 140 }} size="small">
                                        <InputLabel>Mês</InputLabel>
                                        <Select value={selectedMonth} label="Mês" onChange={e => setSelectedMonth(e.target.value)}>
                                            {MONTHS.map(m => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
                                        </Select>
                                    </FormControl>
                                    <FormControl sx={{ minWidth: 120 }} size="small">
                                        <InputLabel>Ano</InputLabel>
                                        <Select value={selectedYear} label="Ano" onChange={e => setSelectedYear(e.target.value)}>
                                            {YEARS.map(y => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                                        </Select>
                                    </FormControl>
                                    <Tooltip title="Voltar para o mês atual">
                                        <Button variant="outlined" size="small"
                                            onClick={() => { setSelectedMonth(now.month()); setSelectedYear(now.year()); }}
                                            startIcon={<ClearIcon />}>
                                            Limpar
                                        </Button>
                                    </Tooltip>
                                </Box>
                            </Collapse>
                        </>
                    )}
                </Box>
            </Paper>

            {/* Layout Master-Detail (2 Colunas) */}
            {isLoading ? (
                <Box sx={{ textAlign: 'center', mt: 6 }}><CircularProgress /></Box>
            ) : listaAtiva.length > 0 ? (
                <Grid container spacing={3}>
                    {/* Coluna Esquerda: Lista de Propostas (Master) */}
                    <Grid size={{ xs: 12, md: 5 }}>
                        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
                            Propostas ({listaAtiva.length})
                        </Typography>
                        <Box sx={{ maxHeight: '70vh', overflowY: 'auto', pr: 1 }}>
                            {listaAtiva.map(aula => (
                                <AulaCard
                                    key={aula.id}
                                    aula={aula}
                                    isSelected={aulaSelecionada?.id === aula.id}
                                    onClick={() => setAulaSelecionada(aula)}
                                    onAction={handleActionClick}
                                    processando={processando}
                                    temConflito={Boolean(conflitosMap[aula.id])}
                                    isCheckable={currentTab === 'pendente'}
                                    isChecked={selectedIds.includes(aula.id)}
                                    onToggleCheck={toggleSelectId}
                                />
                            ))}
                        </Box>
                    </Grid>

                    {/* Coluna Direita: Detalhes e Ações (Detail) */}
                    <Grid size={{ xs: 12, md: 7 }}>
                        {aulaSelecionada ? (
                            <Paper elevation={3} sx={{ p: 3, borderRadius: 3, sticky: true, top: 20 }}>
                                <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={2}>
                                    <Box>
                                        <Typography variant="h5" fontWeight="bold" color="primary.main">
                                            {aulaSelecionada.assunto}
                                        </Typography>
                                        <Box display="flex" gap={1} mt={0.5}>
                                            {aulaSelecionada.isRevisao && <Chip label="Revisão" color="secondary" size="small" />}
                                            {aulaSelecionada.isProva && <Chip label="Prova" color="warning" size="small" />}
                                            {conflitosMap[aulaSelecionada.id] && (
                                                <Chip label="⚠️ Conflito de Horário Mapeado" color="error" size="small" sx={{ fontWeight: 'bold' }} />
                                            )}
                                            <Chip
                                                label={aulaSelecionada.status === 'pendente' ? 'Aguardando aprovação' : aulaSelecionada.status === 'aprovada' ? 'Aprovada' : 'Rejeitada'}
                                                color={aulaSelecionada.status === 'pendente' ? (conflitosMap[aulaSelecionada.id] ? 'error' : 'warning') : aulaSelecionada.status === 'aprovada' ? 'success' : 'error'}
                                                size="small"
                                            />
                                        </Box>
                                    </Box>
                                </Box>

                                {conflitosMap[aulaSelecionada.id] && (
                                    <Alert severity="error" sx={{ mb: 2 }}>
                                        <strong>Alerta de Conflito Preventivo:</strong> Já existe uma aula <em>aprovada</em> neste mesmo laboratório e horário. Aprovar esta proposta pode gerar sobreposição.
                                    </Alert>
                                )}

                                <Divider sx={{ my: 2 }} />

                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Typography variant="body2" color="text.secondary">Laboratório(s)</Typography>
                                        <Typography variant="body1" fontWeight="bold">🏛️ {(aulaSelecionada.laboratorios?.length > 1) ? aulaSelecionada.laboratorios.join(' + ') : (aulaSelecionada.laboratorioSelecionado || '—')}</Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Typography variant="body2" color="text.secondary">Solicitado por</Typography>
                                        <Typography variant="body1" fontWeight="bold">👤 {aulaSelecionada.propostoPorNome || aulaSelecionada.professorNome || 'N/A'}</Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Typography variant="body2" color="text.secondary">Data e Horário</Typography>
                                        <Typography variant="body1" fontWeight="bold">
                                            📅 {(() => { try { const dt = aulaSelecionada.dataInicio?.toDate ? aulaSelecionada.dataInicio.toDate() : (aulaSelecionada.dataInicio || aulaSelecionada.data_inicio); return dayjs(dt).format('DD/MM/YYYY [às] HH:mm'); } catch { return '—'; } })()}
                                        </Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>Cursos Atendidos</Typography>
                                        <Box display="flex" flexWrap="wrap" gap={0.5}>
                                            {(() => {
                                                const cursos = aulaSelecionada.cursos;
                                                let lista = [];
                                                if (Array.isArray(cursos)) lista = cursos;
                                                else if (typeof cursos === 'string') {
                                                    try { lista = JSON.parse(cursos); } catch { lista = cursos.split(','); }
                                                }
                                                const formatados = lista.map(v => {
                                                    const item = LISTA_CURSOS.find(c => c.value === String(v).toLowerCase() || c.label.toLowerCase() === String(v).toLowerCase());
                                                    return item ? item.label : String(v).trim();
                                                }).filter(Boolean);

                                                if (formatados.length === 0) return <Typography variant="body1" fontWeight="bold">—</Typography>;

                                                return formatados.map((cName, idx) => (
                                                    <Chip
                                                        key={idx}
                                                        label={`🎓 ${cName}`}
                                                        size="small"
                                                        color="info"
                                                        variant="outlined"
                                                        sx={{ fontWeight: 600, borderRadius: 1.5 }}
                                                    />
                                                ));
                                            })()}
                                        </Box>
                                    </Grid>
                                </Grid>

                                {aulaSelecionada.observacoes && (
                                    <Box sx={{ mt: 2, p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
                                        <Typography variant="body2" fontWeight="bold">Observações:</Typography>
                                        <Typography variant="body2" color="text.secondary">{aulaSelecionada.observacoes}</Typography>
                                    </Box>
                                )}

                                <Box sx={{ mt: 2, p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
                                    <Typography variant="body2" fontWeight="bold" gutterBottom>
                                        📅 O que já tem neste lab nesse dia ({outrasAulasDia.length})
                                    </Typography>
                                    {outrasAulasDia.length === 0 ? (
                                        <Typography variant="caption" color="text.secondary">
                                            Nenhuma outra aula aprovada neste laboratório neste dia.
                                        </Typography>
                                    ) : (
                                        <Box display="flex" flexWrap="wrap" gap={0.75}>
                                            {outrasAulasDia.map((o) => (
                                                <Chip
                                                    key={o.id}
                                                    size="small"
                                                    variant="outlined"
                                                    label={`${o.horario_slot || dayjs(o.data_inicio).format('HH:mm')} — ${o.assunto}`}
                                                />
                                            ))}
                                        </Box>
                                    )}
                                </Box>

                                {aulaSelecionada.status === 'rejeitada' && aulaSelecionada.motivoRejeicao && (
                                    <Box sx={{ mt: 2, p: 2, bgcolor: 'error.light', color: 'error.contrastText', borderRadius: 2 }}>
                                        <Typography variant="body2" fontWeight="bold">Motivo da Rejeição:</Typography>
                                        <Typography variant="body2">{aulaSelecionada.motivoRejeicao}</Typography>
                                    </Box>
                                )}

                                {aulaSelecionada.status === 'pendente' && (
                                    <Box display="flex" justifyContent="flex-end" gap={2} mt={4}>
                                        <Button
                                            variant="outlined" color="error" size="large" startIcon={<CancelIcon />}
                                            onClick={() => handleActionClick(aulaSelecionada, 'rejeitada')}
                                        >
                                            Rejeitar Proposta
                                        </Button>
                                        <Button
                                            variant="contained" color="success" size="large" startIcon={<CheckCircleIcon />}
                                            onClick={() => handleActionClick(aulaSelecionada, 'aprovada')}
                                        >
                                            Aprovar Proposta
                                        </Button>
                                    </Box>
                                )}
                            </Paper>
                        ) : (
                            <Paper elevation={1} sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
                                <Typography color="text.secondary">Selecione uma proposta à esquerda para ver os detalhes.</Typography>
                            </Paper>
                        )}
                    </Grid>
                </Grid>
            ) : (
                <EmptyState
                    icon={busca.trim() ? undefined : TaskAltIcon}
                    title={busca.trim() ? 'Nenhuma proposta encontrada na busca' : 'Tudo em dia!'}
                    description={busca.trim() ? `Nenhum resultado para "${busca}".` : 'Nenhuma proposta nesta aba.'}
                    action={
                        busca.trim()
                            ? {
                                label: 'Limpar busca',
                                variant: 'outlined',
                                onClick: () => setBusca(''),
                            }
                            : currentTab !== 'aprovada'
                            ? {
                                label: 'Ver aprovadas',
                                variant: 'outlined',
                                onClick: () => setCurrentTab('aprovada'),
                            }
                            : undefined
                    }
                />
            )}

            {/* Diálogo de confirmação com Motivo Obrigatório de Rejeição */}
            <Dialog open={confirmDialog.open} onClose={() => setConfirmDialog({ open: false, aula: null, acao: null })} maxWidth="xs" fullWidth>
                <DialogTitle sx={{
                    bgcolor: confirmDialog.acao === 'aprovada' ? 'success.main' : 'error.main',
                    color: 'white'
                }}>
                    {confirmDialog.acao === 'aprovada' ? '✅ Confirmar Aprovação' : '❌ Confirmar Rejeição'}
                </DialogTitle>
                <DialogContent sx={{ mt: 2 }}>
                    <DialogContentText>
                        {confirmDialog.acao === 'aprovada'
                            ? <>Você está aprovando a aula <strong>"{confirmDialog.aula?.assunto}"</strong>. Ela será incluída no cronograma oficial.</>
                            : <>Você está rejeitando a aula <strong>"{confirmDialog.aula?.assunto}"</strong>. Informe abaixo o motivo obrigatório.</>
                        }
                    </DialogContentText>

                    {confirmDialog.acao === 'rejeitada' && (
                        <>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 2 }}>
                                {[
                                    'Lab em manutenção',
                                    'Choque de horário',
                                    'Falta informação',
                                    'Lab inadequado para a prática',
                                ].map((motivo) => (
                                    <Chip
                                        key={motivo}
                                        size="small"
                                        variant={motivoRejeicao === motivo ? 'filled' : 'outlined'}
                                        color="error"
                                        label={motivo}
                                        onClick={() => {
                                            setMotivoRejeicao(motivo);
                                            setMotivoErro(false);
                                        }}
                                    />
                                ))}
                            </Box>
                            <TextField
                                fullWidth
                                multiline
                                rows={3}
                                label="Motivo da Rejeição *"
                                placeholder="Ex: Laboratório indisponível para manutenção."
                                value={motivoRejeicao}
                                onChange={e => {
                                    setMotivoRejeicao(e.target.value);
                                    if (e.target.value.trim()) setMotivoErro(false);
                                }}
                                error={motivoErro}
                                helperText={motivoErro ? 'O motivo é obrigatório para rejeitar.' : ''}
                                sx={{ mt: 1.5 }}
                            />
                        </>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setConfirmDialog({ open: false, aula: null, acao: null })}>
                        Cancelar
                    </Button>
                    <Button
                        variant="contained"
                        color={confirmDialog.acao === 'aprovada' ? 'success' : 'error'}
                        onClick={handleConfirmarAcao}
                        startIcon={confirmDialog.acao === 'aprovada' ? <CheckCircleIcon /> : <CancelIcon />}
                    >
                        {confirmDialog.acao === 'aprovada' ? 'Sim, aprovar' : 'Sim, rejeitar'}
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={atalhosAprovOpen} onClose={() => setAtalhosAprovOpen(false)} maxWidth="xs" fullWidth>
                <DialogTitle>Atalhos de Teclado — Aprovações</DialogTitle>
                <DialogContent dividers>
                    <Stack spacing={1.2}>
                        <Typography variant="body2"><strong>J</strong> — Selecionar próxima proposta</Typography>
                        <Typography variant="body2"><strong>K</strong> — Selecionar proposta anterior</Typography>
                        <Typography variant="body2"><strong>A</strong> — Aprovar proposta selecionada</Typography>
                        <Typography variant="body2"><strong>R</strong> — Rejeitar proposta selecionada</Typography>
                        <Typography variant="body2"><strong>?</strong> — Abrir/fechar esta ajuda</Typography>
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setAtalhosAprovOpen(false)}>Fechar</Button>
                </DialogActions>
            </Dialog>

            <Snackbar open={snackbar.open} autoHideDuration={5000} onClose={() => setSnackbar(p => ({ ...p, open: false }))}>
                <Alert onClose={() => setSnackbar(p => ({ ...p, open: false }))} severity={snackbar.severity} sx={{ width: '100%' }}>
                    {snackbar.message}
                </Alert>
            </Snackbar>
        </Container>
    );
}

export default GerenciarAprovacoes;

