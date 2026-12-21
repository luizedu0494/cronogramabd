import React, { useState, useEffect, useCallback } from 'react';
import { useTheme, alpha } from '@mui/material/styles';
import {
    Container, Typography, TextField, Button, Grid, MenuItem, FormControl, InputLabel,
    Select, Box, Paper, Snackbar, Alert, CircularProgress, OutlinedInput, Chip, IconButton, Tooltip,
    List, ListItem, ListItemText, FormHelperText, Autocomplete, Dialog, DialogTitle, DialogContent,
    DialogActions, ToggleButton, ToggleButtonGroup, Collapse, Accordion, AccordionSummary, AccordionDetails
} from '@mui/material';
import { ArrowBack, Delete as DeleteIcon, Add as AddIcon, Lock as LockIcon, MenuBook as MenuBookIcon, Assignment as AssignmentIcon, ExpandMore as ExpandMoreIcon } from '@mui/icons-material';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers';
import { DatePicker } from '@mui/x-date-pickers';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from './supabaseConfig';
import { aulaService } from './services/aulaService';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import { LISTA_LABORATORIOS, TIPOS_LABORATORIO } from './constants/laboratorios';
import { useLaboratorios } from './hooks/useLaboratorios';
import { useOcupacao } from './hooks/useOcupacao';
import { useProfessores } from './hooks/useProfessores';
import { LISTA_CURSOS as LISTA_CURSOS_CONSTANTS } from './constants/cursos';
import PropTypes from 'prop-types';
import DialogConfirmacao from './components/DialogConfirmacao';
import GradeDisponibilidade from './components/GradeDisponibilidade';
import { toDataLocal } from './utils/dateHelper';
import { buscarAulasPorDia } from './utils/aulaQueries';
import { autoRejeitarPendentesConflitantes } from './utils/conflitoUtils';
import { registrarLogEdicao } from './services/loggerService';

dayjs.locale('pt-br');

import { BLOCOS_HORARIO } from './constants/horarios';

const TIPOS_REVISAO = [
    { value: 'revisao_conteudo',  label: 'Revisão de Conteúdo',  icon: '📖' },
    { value: 'revisao_pre_prova', label: 'Revisão Pré-Prova',    icon: '📝' },
    { value: 'aula_reforco',      label: 'Aula de Reforço',      icon: '💡' },
    { value: 'pratica_extra',     label: 'Prática Extra',        icon: '🔬' },
    { value: 'monitoria',         label: 'Monitoria',            icon: '🎓' },
    { value: 'outro',             label: 'Outro',                icon: '📌' },
];

const getValidUid = (rawUid) => {
    if (!rawUid || typeof rawUid !== 'string') return null;
    const trimmed = rawUid.trim();
    if (!trimmed || ['user', 'desconhecido', 'sys', 'null', 'undefined', 'usr_coordenador'].includes(trimmed.toLowerCase())) {
        return null;
    }
    return trimmed;
};

function ProporAulaForm({ userInfo, currentUser, initialDate, initialQuickData, onSuccess, onCancel, isModal, formTitle, aulaId: propAulaId }) {
    const theme = useTheme();
    const isDarkMode = theme.palette.mode === 'dark';

    // 'aula' | 'revisao' | 'prova' — escolha antes de preencher o resto
    const [tipoEntrada, setTipoEntrada] = useState('aula');

    const [formData, setFormData] = useState({
        assunto: '', observacoes: '', materiais: '', tipoAtividade: '', cursos: [], liga: '',
        dataInicio: initialDate ? dayjs(initialDate) : null, horarioSlotString: [], dynamicLabs: [{ tipo: '', laboratorios: [] }],
        // Campos exclusivos de revisão
        tipoRevisao: 'revisao_conteudo',
        professorRevisao: '',
        professorId: null,
        professorNome: '',
    });
    const [errors, setErrors] = useState({});
    const [loadingSubmit, setLoadingSubmit] = useState(false);
    const [templatesAula, setTemplatesAula] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem('cronolab_templates_aula') || '[]');
        } catch {
            return [];
        }
    });
    const [templateNome, setTemplateNome] = useState('');
    const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [openSnackbar, setOpenSnackbar] = useState(false);
    const [snackbarMessage, setSnackbarMessage] = useState('');
    const [snackbarSeverity, setSnackbarSeverity] = useState('success');
    const [openDuplicateDialog, setOpenDuplicateDialog] = useState(false);
    const [conflitos, setConflitos] = useState([]);
    const [semanasRecorrencia, setSemanasRecorrencia] = useState(1);
    const [bannerRascunhoVisivel, setBannerRascunhoVisivel] = useState(() => {
        if (propAulaId || initialQuickData?.laboratorio || initialQuickData?.assunto) return false;
        try {
            const raw = localStorage.getItem('cronolab_rascunho_proposta');
            if (!raw) return false;
            const parsed = JSON.parse(raw);
            return Boolean(parsed?.formData?.assunto?.trim() || parsed?.formData?.cursos?.length);
        } catch {
            return false;
        }
    });
    const [copiedTecnicos, setCopiedTecnicos] = useState(null);
    const [searchParams] = useSearchParams();
    const { ativos: labsAtivos, tipos: tiposLab } = useLaboratorios();
    const { ativos: professoresAtivos, sugerirProfessor, refetch: refetchProfessores } = useProfessores(Boolean(userInfo));
    const primeiroSlot = formData.horarioSlotString?.[0];
    const [ocupInicioISO, ocupFimISO] = React.useMemo(() => {
        if (!formData.dataInicio || !dayjs(formData.dataInicio).isValid() || !primeiroSlot) return [null, null];
        const [iniStr, fimStr] = String(primeiroSlot).split('-');
        if (!iniStr || !fimStr) return [null, null];
        const [hIni, mIni] = iniStr.split(':').map(Number);
        const [hFim, mFim] = fimStr.split(':').map(Number);
        const base = dayjs(formData.dataInicio);
        return [
            base.hour(hIni).minute(mIni).second(0).millisecond(0).toISOString(),
            base.hour(hFim).minute(mFim).second(0).millisecond(0).toISOString(),
        ];
    }, [formData.dataInicio, primeiroSlot]);
    const { ocupacaoPorLab, isError: ocupacaoErro } = useOcupacao(ocupInicioISO, ocupFimISO, isEditMode ? aulaId : null);

    const isCoordenador = userInfo?.role === 'coordenador';
    const [openConfirmModal, setOpenConfirmModal] = useState(false);
    const [aulasParaConfirmar, setAulasParaConfirmar] = useState([]);
    const [openKeepDataDialog, setOpenKeepDataDialog] = useState(false);
    
    // --- MUDANÇA AQUI: Estado agora guarda um Objeto { horario: "Nome da Aula" } ---
    const [infoOcupacao, setInfoOcupacao] = useState({});
    
    const [verificandoDisp, setVerificandoDisp] = useState(false);
    const [diasTotalmenteOcupados, setDiasTotalmenteOcupados] = useState([]);
    const [diasParcialmenteOcupados, setDiasParcialmenteOcupados] = useState([]);
    const [mesVisivel, setMesVisivel] = useState(dayjs());
    const [loadingCalendario, setLoadingCalendario] = useState(false);

    const [secao1Completa, setSecao1Completa] = useState(false);
    const [secaoDataCompleta, setSecaoDataCompleta] = useState(false);
    const [secao2Completa, setSecao2Completa] = useState(false);
    const [refreshDisp, setRefreshDisp] = useState(0);

    const [gradeAberta, setGradeAberta] = useState(false);
    const [aulasDoMesState, setAulasDoMesState] = useState([]);
    const [eventosDoMesState, setEventosDoMesState] = useState([]);
    const [periodosBloqueados, setPeriodosBloqueados] = useState([]);

    const isDayBlocked = useCallback((day) => {
        if (!day || !dayjs(day).isValid()) return false;
        const target = dayjs(day);
        return periodosBloqueados.some(p => target.isBetween(p.start, p.end, 'day', '[]'));
    }, [periodosBloqueados]);

    const statusLab = useCallback((labParam) => {
        if (!formData.dataInicio) return 'indefinido';
        if (isDayBlocked(formData.dataInicio)) return 'ocupado';
        const dataStr = dayjs(formData.dataInicio).format('YYYY-MM-DD');
        const horariosForm = formData.horarioSlotString || [];

        // Suporta receber ou o id (ex: 'multidisciplinar_2') ou o objeto lab
        const targetLab = typeof labParam === 'object' ? labParam : LISTA_LABORATORIOS.find(l => l.id === labParam || l.name === labParam);
        const targetId = targetLab?.id || labParam;
        const targetName = targetLab?.name || labParam;

        const aulasDoLab = aulasDoMesState.filter(a => {
            const dataAula = toDataLocal(a.dataInicio);
            const labMatch = a.laboratorioSelecionado === targetId || a.laboratorioSelecionado === targetName || a.laboratorio === targetName || a.laboratorio === targetId;
            const statusValido = !a.status || ['aprovada', 'pendente'].includes(a.status);
            return labMatch && dataAula === dataStr && statusValido;
        });

        if (aulasDoLab.length === 0) return 'livre';

        const horariosOcupadosLab = aulasDoLab.flatMap(a =>
            Array.isArray(a.horarioSlotString) ? a.horarioSlotString : [a.horarioSlotString]
        );

        if (horariosForm.length === 0) {
            // Se nenhum horário foi selecionado no formulário ainda, indica que o lab tem reservas no dia ('parcial')
            return 'parcial';
        }

        const temConflito = horariosForm.some(h => horariosOcupadosLab.includes(h));
        return temConflito ? 'ocupado' : 'livre';
    }, [formData.dataInicio, formData.horarioSlotString, aulasDoMesState, isDayBlocked]);

    const navigate = useNavigate();
    const location = useLocation();
    const { aulaId: paramAulaId } = useParams();
    const aulaId = propAulaId || paramAulaId;

    useEffect(() => {
        if (aulaId || !initialQuickData) return;
        const { laboratorio, horario, assunto, cursos, tipoEntrada: tipoQB } = initialQuickData;
        if (!laboratorio && !horario && !assunto && !cursos?.length && !tipoQB) return;
        if (tipoQB) setTipoEntrada(tipoQB);
        setFormData((prev) => {
            const next = { ...prev };
            if (assunto) next.assunto = assunto;
            if (Array.isArray(cursos) && cursos.length > 0) next.cursos = cursos;
            if (horario) next.horarioSlotString = [horario];
            if (laboratorio) {
                const labInfo = (labsAtivos || []).find((l) => l.name === laboratorio);
                next.dynamicLabs = [{ tipo: labInfo?.tipo || '', laboratorios: [laboratorio] }];
            }
            return next;
        });
    }, [initialQuickData, aulaId, labsAtivos]);

    useEffect(() => {
        if (aulaId) return;
        const labParam = searchParams.get('lab');
        const dataParam = searchParams.get('data');
        const horarioParam = searchParams.get('horario');
        if (!labParam && !dataParam && !horarioParam) return;

        setFormData((prev) => {
            const next = { ...prev };
            if (dataParam && dayjs(dataParam).isValid()) {
                next.dataInicio = dayjs(dataParam);
            }
            if (horarioParam) {
                next.horarioSlotString = [horarioParam];
            }
            if (labParam) {
                const labInfo = (labsAtivos || []).find((l) => l.name === labParam);
                next.dynamicLabs = [{ tipo: labInfo?.tipo || '', laboratorios: [labParam] }];
            }
            return next;
        });
    }, [searchParams, aulaId, labsAtivos]);

    useEffect(() => {
        if (aulaId) {
            setSecao1Completa(true);
            return;
        }
        const completa = formData.assunto.trim() !== '' && formData.cursos.length > 0;
        setSecao1Completa(completa);
    }, [formData.assunto, formData.cursos, aulaId]);

    useEffect(() => {
        if (aulaId) {
            setSecaoDataCompleta(true);
            return;
        }
        setSecaoDataCompleta(Boolean(formData.dataInicio) && secao1Completa);
    }, [formData.dataInicio, secao1Completa, aulaId]);

    useEffect(() => {
        if (aulaId) {
            setSecao2Completa(true);
            return;
        }
        const dataEHorarioValidos = Boolean(formData.dataInicio) && (formData.horarioSlotString || []).length > 0;
        setSecao2Completa(secao1Completa && dataEHorarioValidos);
    }, [formData.dataInicio, formData.horarioSlotString, secao1Completa, aulaId]);

    // Salva rascunho em localStorage para resiliencia offline
    const handleSalvarRascunhoLocal = useCallback((dados) => {
        try {
            if (!isEditMode && dados.assunto.trim()) {
                localStorage.setItem('cronolab_rascunho_proposta', JSON.stringify({
                    ...dados,
                    dataInicio: dados.dataInicio ? dayjs(dados.dataInicio).toISOString() : null
                }));
            }
        } catch (e) {
            console.warn('Erro ao salvar rascunho:', e);
        }
    }, [isEditMode]);

    useEffect(() => {
        handleSalvarRascunhoLocal(formData);
    }, [formData, handleSalvarRascunhoLocal]);

    const handleRestaurarRascunhoLocal = () => {
        try {
            const raw = localStorage.getItem('cronolab_rascunho_proposta');
            if (raw) {
                const parsed = JSON.parse(raw);
                setFormData({
                    ...parsed,
                    dataInicio: parsed.dataInicio ? dayjs(parsed.dataInicio) : null
                });
                setSnackbarMessage('✅ Rascunho salvo restaurado!');
                setSnackbarSeverity('info');
                setOpenSnackbar(true);
            }
        } catch (e) {
            console.error('Erro ao restaurar rascunho:', e);
        }
    };

    const handleRepetirUltimaProposta = async () => {
        try {
            if (!currentUser?.uid) return;
            const { data: snap, error } = await supabase
                .from('aulas')
                .select('*')
                .eq('proposto_por_uid', currentUser.uid)
                .order('created_at', { ascending: false })
                .limit(1);

            if (!error && snap && snap.length > 0) {
                const ultima = snap[0];
                const labNome = ultima.laboratorio || ultima.laboratorioSelecionado;
                const labObj = LISTA_LABORATORIOS.find(l => l.name === labNome || l.id === labNome);
                if (ultima.is_revisao || ultima.isRevisao) setTipoEntrada('revisao');
                else if (ultima.is_prova || ultima.isProva) setTipoEntrada('prova');

                const slot = ultima.horario_slot || ultima.horarioSlotString;

                setFormData(prev => ({
                    ...prev,
                    assunto: ultima.assunto || '',
                    observacoes: ultima.observacoes || '',
                    tipoAtividade: ultima.tipo_atividade || ultima.tipoAtividade || '',
                    cursos: ultima.cursos || [],
                    liga: ultima.liga || '',
                    dataInicio: null,
                    horarioSlotString: Array.isArray(slot) ? slot : [slot],
                    dynamicLabs: [{ tipo: labObj ? labObj.tipo : '', laboratorios: [labNome] }],
                    tipoRevisao: ultima.tipo_revisao || ultima.tipoRevisao || 'revisao_conteudo',
                    professorRevisao: ultima.professor_revisao || ultima.professorRevisao || '',
                }));
                setSnackbarMessage('🔄 Proposta anterior duplicada com sucesso! Selecione a nova data.');
                setSnackbarSeverity('success');
                setOpenSnackbar(true);
            } else {
                setSnackbarMessage('Nenhuma proposta anterior encontrada para repetir.');
                setSnackbarSeverity('warning');
                setOpenSnackbar(true);
            }
        } catch (e) {
            console.error('Erro ao repetir proposta:', e);
            setSnackbarMessage('Erro ao buscar última proposta.');
            setSnackbarSeverity('error');
            setOpenSnackbar(true);
        }
    };

    // Reseta seleção de laboratórios e horários ao mudar de data no modo de inclusão
    useEffect(() => {
        if (isEditMode || !formData.dataInicio) return;
        setFormData(prev => ({
            ...prev,
            horarioSlotString: [],
            dynamicLabs: [{ tipo: '', laboratorios: [] }],
        }));
        setInfoOcupacao({});
    }, [formData.dataInicio, isEditMode]);

    useEffect(() => {
        if (aulaId) {
            setSecao1Completa(true);
            return;
        }
        const completa = formData.assunto.trim() !== '' && formData.cursos.length > 0;
        setSecao1Completa(completa);
    }, [formData.assunto, formData.cursos, aulaId]);

    useEffect(() => {
        if (aulaId) {
            setSecao2Completa(true);
            return;
        }
        const dataEHorarioValidos = Boolean(formData.dataInicio) && (formData.horarioSlotString || []).length > 0;
        setSecao2Completa(secao1Completa && dataEHorarioValidos);
    }, [formData.dataInicio, formData.horarioSlotString, secao1Completa, aulaId]);

    useEffect(() => {
        const fetchOcupacaoDoMes = async () => {
            setLoadingCalendario(true);
            const inicioDoMesIso = mesVisivel.startOf('month').toISOString();
            const fimDoMesIso = mesVisivel.endOf('month').toISOString();
            try {
                const { data: aulasRes } = await supabase
                    .from('aulas')
                    .select('*')
                    .gte('data_inicio', inicioDoMesIso)
                    .lte('data_inicio', fimDoMesIso);

                const aulasDoMes = (aulasRes || []).map(a => ({
                    ...a,
                    laboratorioSelecionado: a.laboratorio || a.laboratorioSelecionado,
                    horarioSlotString: a.horario_slot || a.horarioSlotString,
                    dataInicio: a.data_inicio
                }));
                setAulasDoMesState(aulasDoMes);
                
                const { data: eventosRes } = await supabase
                    .from('eventos_manutencao')
                    .select('*')
                    .gte('data_inicio', inicioDoMesIso)
                    .lte('data_inicio', fimDoMesIso);

                const eventosDoMes = (eventosRes || []).map(e => ({
                    ...e,
                    laboratorio: e.laboratorio,
                    horarioSlotString: e.horario_slot || e.horarioSlotString,
                    dataInicio: e.data_inicio
                }));
                setEventosDoMesState(eventosDoMes);

                const { data: periodosRes } = await supabase
                    .from('periodos_sem_atividade')
                    .select('*')
                    .lte('data_inicio', fimDoMesIso)
                    .gte('data_fim', inicioDoMesIso);

                const periodosList = (periodosRes || []).map(p => ({
                    id: p.id,
                    ...p,
                    start: dayjs(p.data_inicio).startOf('day'),
                    end: dayjs(p.data_fim).endOf('day')
                }));
                setPeriodosBloqueados(periodosList);

                const ocupacaoPorDia = {};
                aulasDoMes.forEach(aula => {
                    const dia = dayjs(aula.dataInicio).format('YYYY-MM-DD');
                    if (!ocupacaoPorDia[dia]) ocupacaoPorDia[dia] = new Set();
                    ocupacaoPorDia[dia].add(`${aula.laboratorioSelecionado}-${aula.horarioSlotString}`);
                });

                eventosDoMes.forEach(evento => {
                    const dia = dayjs(evento.dataInicio).format('YYYY-MM-DD');
                    if (!ocupacaoPorDia[dia]) ocupacaoPorDia[dia] = new Set();
                    if (evento.laboratorio === 'Todos') {
                        LISTA_LABORATORIOS.forEach(lab => {
                            BLOCOS_HORARIO.forEach(bloco => {
                                ocupacaoPorDia[dia].add(`${lab.name}-${bloco.value}`);
                            });
                        });
                    } else {
                        BLOCOS_HORARIO.forEach(bloco => {
                            ocupacaoPorDia[dia].add(`${evento.laboratorio}-${bloco.value}`);
                        });
                    }
                });

                (periodosRes || []).forEach(periodo => {
                    let cursor = dayjs(periodo.data_inicio).startOf('day');
                    const limit = dayjs(periodo.data_fim).endOf('day');
                    while (cursor.isBefore(limit)) {
                        const dia = cursor.format('YYYY-MM-DD');
                        if (!ocupacaoPorDia[dia]) ocupacaoPorDia[dia] = new Set();
                        LISTA_LABORATORIOS.forEach(lab => {
                            BLOCOS_HORARIO.forEach(bloco => {
                                ocupacaoPorDia[dia].add(`${lab.name}-${bloco.value}`);
                            });
                        });
                        cursor = cursor.add(1, 'day');
                    }
                });

                const totalSlotsPossiveis = LISTA_LABORATORIOS.length * BLOCOS_HORARIO.length;
                const diasTotalmenteLotados = [];
                const diasComAlgumaAula = [];
                for (const dia in ocupacaoPorDia) {
                    diasComAlgumaAula.push(dia);
                    if (ocupacaoPorDia[dia].size >= totalSlotsPossiveis) diasTotalmenteLotados.push(dia);
                }
                setDiasTotalmenteOcupados(diasTotalmenteLotados);
                setDiasParcialmenteOcupados(diasComAlgumaAula);
            } catch (error) {
                console.error("Erro ao buscar ocupação do mes:", error);
            } finally {
                setLoadingCalendario(false);
            }
        };
        fetchOcupacaoDoMes();
    }, [mesVisivel]);

    useEffect(() => {
        if (!formData.dataInicio || !dayjs(formData.dataInicio).isValid()) return;
        const dataStr = dayjs(formData.dataInicio).format('YYYY-MM-DD');
        buscarAulasPorDia(dataStr).then(aulasDia => {
            if (aulasDia && aulasDia.length > 0) {
                setAulasDoMesState(prev => {
                    const filtradas = prev.filter(a => toDataLocal(a.dataInicio) !== dataStr);
                    return [...filtradas, ...aulasDia];
                });
            }
        });
    }, [formData.dataInicio]);

    // --- VERIFICAÇÃO COM DETALHES DE QUEM OCUPA ---
    useEffect(() => {
        const verificarDisponibilidadeHorarios = async () => {
            const laboratoriosParaVerificar = formData.dynamicLabs.flatMap(lab => lab.laboratorios).filter(Boolean);
            if (!formData.dataInicio || laboratoriosParaVerificar.length === 0) {
                setInfoOcupacao({});
                return;
            }
            setVerificandoDisp(true);
            try {
                const diaSelecionado = dayjs(formData.dataInicio).startOf('day');
                const inicioIso = diaSelecionado.toISOString();
                const fimIso = diaSelecionado.add(1, 'day').toISOString();
                
                // 1. Busca Aulas
                const { data: aulasRes } = await supabase
                    .from('aulas')
                    .select('*')
                    .in('laboratorio', laboratoriosParaVerificar)
                    .gte('data_inicio', inicioIso)
                    .lt('data_inicio', fimIso);
                
                // 2. Busca Eventos
                const { data: eventosRes } = await supabase
                    .from('eventos_manutencao')
                    .select('*')
                    .gte('data_inicio', inicioIso)
                    .lte('data_inicio', diaSelecionado.endOf('day').toISOString());

                // 3. Busca Períodos sem atividade
                const { data: periodosRes } = await supabase
                    .from('periodos_sem_atividade')
                    .select('*')
                    .lte('data_inicio', fimIso)
                    .gte('data_fim', inicioIso);

                const ocupacaoMap = {};

                (aulasRes || []).forEach(data => {
                    if (data.id !== aulaId) {
                        const st = data.status || 'aprovada';
                        const slot = data.horario_slot || data.horarioSlotString;
                        if (!ocupacaoMap[slot] || ocupacaoMap[slot].status !== 'aprovada') {
                            ocupacaoMap[slot] = {
                                assunto: data.assunto,
                                status: st
                            };
                        }
                    }
                });

                (eventosRes || []).forEach(data => {
                    if (data.laboratorio === 'Todos' || laboratoriosParaVerificar.includes(data.laboratorio)) {
                        const slot = data.horario_slot || data.horarioSlotString;
                        if (slot) {
                            ocupacaoMap[slot] = {
                                assunto: data.titulo || "Evento/Manutenção",
                                status: 'evento'
                            };
                        }
                    }
                });

                (periodosRes || []).forEach(p => {
                    const pStart = dayjs(p.data_inicio).startOf('day');
                    const pEnd = dayjs(p.data_fim).endOf('day');
                    if (diaSelecionado.isBetween(pStart, pEnd, 'day', '[]')) {
                        BLOCOS_HORARIO.forEach(bloco => {
                            ocupacaoMap[bloco.value] = {
                                assunto: `🚫 Período Inativo: ${p.descricao}`,
                                status: 'evento'
                            };
                        });
                    }
                });
                
                setInfoOcupacao(ocupacaoMap);

            } catch (error) {
                console.error("Erro ao verificar disponibilidade:", error);
            } finally {
                setVerificandoDisp(false);
            }
        };
        verificarDisponibilidadeHorarios();
    }, [formData.dataInicio, formData.dynamicLabs, aulaId, refreshDisp]);

    useEffect(() => {
        const loadAulaData = async () => {
            if (aulaId) {
                setIsEditMode(true);
                try {
                    const { data, error } = await supabase
                        .from('aulas')
                        .select('*, aula_cursos(curso)')
                        .eq('id', aulaId)
                        .single();

                    if (!error && data) {
                        const labNome = data.laboratorio || data.laboratorioSelecionado;
                        const labObj = LISTA_LABORATORIOS.find(l => l.name === labNome);
                        
                        // Sincronizar Modo da Atividade (Aula Normal, Revisão, Prova)
                        if (data.is_revisao || data.isRevisao || data.tipo_atividade === 'revisao') {
                            setTipoEntrada('revisao');
                        } else if (data.is_prova || data.isProva || data.tipo_atividade === 'prova') {
                            setTipoEntrada('prova');
                        } else {
                            setTipoEntrada('aula');
                        }

                        const slot = data.horario_slot || data.horarioSlotString;
                        const cursosRel = Array.isArray(data.aula_cursos) ? data.aula_cursos.map(c => c.curso) : [];
                        const cursosCarregados = (data.cursos && data.cursos.length) ? data.cursos : cursosRel;

                        setFormData({
                            assunto: data.assunto || '',
                            observacoes: data.observacoes || '',
                            materiais: data.materiais || '',
                            tipoAtividade: data.tipo_atividade || data.tipoAtividade || 'aula',
                            cursos: cursosCarregados,
                            liga: data.liga || '',
                            dataInicio: dayjs(data.data_inicio || data.dataInicio),
                            horarioSlotString: Array.isArray(slot) ? slot : [slot],
                            dynamicLabs: [{ tipo: labObj ? labObj.tipo : '', laboratorios: [labNome] }],
                            tipoRevisao: data.tipo_revisao || data.tipoRevisao || 'revisao_conteudo',
                            professorRevisao: data.professor_revisao || data.professorRevisao || '',
                            professorId: data.professor_id || null,
                            professorNome: data.professor_nome || '',
                        });
                    }
                } catch (error) {
                    console.error("Erro ao carregar aula:", error);
                }
            }
        };
        loadAulaData();
    }, [aulaId]);

    useEffect(() => {
        if (location.state && !aulaId) {
            const { labIdPreSelecionado, horarioPreSelecionado, dataPreSelecionada } = location.state;
            if (dataPreSelecionada || horarioPreSelecionado || labIdPreSelecionado) {
                setFormData(prev => {
                    const newData = { ...prev };
                    if (dataPreSelecionada) newData.dataInicio = dayjs(dataPreSelecionada);
                    if (horarioPreSelecionado) newData.horarioSlotString = [horarioPreSelecionado];
                    if (labIdPreSelecionado) {
                        const labObj = LISTA_LABORATORIOS.find(l => l.id === labIdPreSelecionado || l.name === labIdPreSelecionado);
                        if (labObj) {
                            newData.dynamicLabs = [{ tipo: labObj.tipo, laboratorios: [labObj.name] }];
                        }
                    }
                    return newData;
                });
            }
        }
    }, [location.state, aulaId]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
        if (errors[name]) setErrors(prev => ({ ...prev, [name]: null }));
    };

    const handleLabTipoChange = (index, tipo) => {
        const newLabs = [...formData.dynamicLabs];
        newLabs[index] = { ...newLabs[index], tipo, laboratorios: [] };
        setFormData(prev => ({ ...prev, dynamicLabs: newLabs }));
    };

    const handleLabSelectionChange = (index, laboratorios) => {
        const newLabs = [...formData.dynamicLabs];
        newLabs[index] = { ...newLabs[index], laboratorios };
        setFormData(prev => ({ ...prev, dynamicLabs: newLabs }));
    };

    const handleAddLabField = () => {
        setFormData(prev => ({ ...prev, dynamicLabs: [...prev.dynamicLabs, { tipo: '', laboratorios: [] }] }));
    };

    const handleRemoveLabField = (index) => {
        const newLabs = formData.dynamicLabs.filter((_, i) => i !== index);
        setFormData(prev => ({ ...prev, dynamicLabs: newLabs.length ? newLabs : [{ tipo: '', laboratorios: [] }] }));
    };

    const validate = () => {
        const newErrors = {};
        if (!formData.assunto.trim()) newErrors.assunto = 'Obrigatório';
        if (formData.cursos.length === 0) newErrors.cursos = 'Selecione pelo menos um curso';
        if (!formData.dataInicio) newErrors.dataInicio = 'Selecione a data';
        if (formData.horarioSlotString.length === 0) newErrors.horarioSlotString = 'Selecione o horário';
        const labsValidos = formData.dynamicLabs.every(lab => lab.tipo && lab.laboratorios.length > 0);
        if (!labsValidos) newErrors.dynamicLabs = 'Preencha todos os campos de laboratório';

        // Verifica se algum horário selecionado está ocupado por aula aprovada ou evento
        const horariosOcupados = formData.horarioSlotString.filter(slot => {
            const info = infoOcupacao[slot];
            return info && (info.status === 'aprovada' || info.status === 'evento');
        });
        if (horariosOcupados.length > 0) {
            const detalhes = horariosOcupados.map(slot => {
                const bloco = BLOCOS_HORARIO.find(b => b.value === slot);
                const info = infoOcupacao[slot];
                const nome = typeof info === 'string' ? info : (info?.assunto || 'Agendamento Confirmado');
                return `${bloco?.label || slot} (ocupado por: ${nome})`;
            }).join('; ');
            newErrors.horarioSlotString = `Horário(s) indisponível(is): ${detalhes}`;
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const prepareAndConfirm = async () => {
        if (!validate()) return;
        setLoadingSubmit(true);
        try {
            const aulasParaAgendar = [];
            const dataBase = dayjs(formData.dataInicio);
            const totalSemanas = isEditMode ? 1 : Math.max(1, Number(semanasRecorrencia) || 1);

            for (let semanaIdx = 0; semanaIdx < totalSemanas; semanaIdx++) {
                const diaSemanaAtual = dataBase.add(semanaIdx * 7, 'day');
                if (isDayBlocked(diaSemanaAtual) && totalSemanas > 1) continue;

                for (const slot of formData.horarioSlotString) {
                    const [inicioStr, fimStr] = slot.split('-');
                    const dataHoraInicio = diaSemanaAtual.hour(parseInt(inicioStr.split(':')[0])).minute(parseInt(inicioStr.split(':')[1])).second(0).millisecond(0);
                    const dataHoraFim = diaSemanaAtual.hour(parseInt(fimStr.split(':')[0])).minute(parseInt(fimStr.split(':')[1])).second(0).millisecond(0);

                    for (const labGroup of formData.dynamicLabs) {
                        for (const labName of labGroup.laboratorios) {
                            aulasParaAgendar.push({
                                assunto: formData.assunto,
                                observacoes: formData.observacoes,
                                materiais: formData.materiais,
                                tipoAtividade: formData.tipoAtividade,
                                cursos: formData.cursos,
                                liga: formData.liga,
                                laboratorioSelecionado: labName,
                                dataInicio: dataHoraInicio,
                                dataFim: dataHoraFim,
                                horarioSlotString: slot,
                            professorUid: userInfo?.uid || currentUser?.uid || userInfo?.email || currentUser?.email,
                            professorId: formData.professorId || null,
                            professorNome: formData.professorNome || null,
                            propostoPorUid: userInfo?.uid || currentUser?.uid || userInfo?.email || currentUser?.email,
                            propostoPorNome: userInfo?.name || currentUser?.displayName || currentUser?.email || 'Técnico',
                            status: (userInfo?.role === 'coordenador') ? 'aprovada' : 'pendente',
                            createdAt: new Date().toISOString(),
                            // Campos de revisão
                            isRevisao: tipoEntrada === 'revisao',
                            tipoRevisao: tipoEntrada === 'revisao' ? formData.tipoRevisao : null,
                            tipoRevisaoLabel: tipoEntrada === 'revisao'
                                ? (TIPOS_REVISAO.find(t => t.value === formData.tipoRevisao)?.label || '')
                                : null,
                            professorRevisao: tipoEntrada === 'revisao' ? (formData.professorRevisao || '') : null,
                            isProva: tipoEntrada === 'prova',
                            });
                        }
                    }
                }
            }

            const conflitosEncontrados = [];
            for (const nova of aulasParaAgendar) {
                const inicioIso = nova.dataInicio.toISOString();
                const { data: conflitosRes } = await supabase
                    .from('aulas')
                    .select('*')
                    .eq('laboratorio', nova.laboratorioSelecionado)
                    .eq('data_inicio', inicioIso)
                    .eq('horario_slot', nova.horarioSlotString);

                (conflitosRes || []).forEach(docData => {
                    if (docData.id !== aulaId && docData.status !== 'rejeitada') {
                        conflitosEncontrados.push({ novaAula: nova, conflito: { id: docData.id, ...docData } });
                    }
                });
            }

            if (conflitosEncontrados.length > 0) {
                setConflitos(conflitosEncontrados);
                setAulasParaConfirmar(aulasParaAgendar);
                setOpenDuplicateDialog(true);
            } else {
                setAulasParaConfirmar(aulasParaAgendar);
                setOpenConfirmModal(true);
            }
        } catch (error) {
            console.error("Erro ao preparar agendamento:", error);
        } finally {
            setLoadingSubmit(false);
        }
    };

    const handleAulasComConflito = async (substituir) => {
        setOpenDuplicateDialog(false);
        if (substituir) {
            setLoadingSubmit(true);
            try {
                const idsParaDeletar = conflitos.map(c => c.conflito.id);
                await supabase.from('aulas').delete().in('id', idsParaDeletar);
                setOpenConfirmModal(true);
            } catch (error) {
                console.error("Erro ao substituir aulas:", error);
            } finally {
                setLoadingSubmit(false);
            }
        } else {
            setOpenConfirmModal(true);
        }
    };

    const handleConfirmSave = async () => {
        setOpenConfirmModal(false);
        setLoadingSubmit(true);
        try {
            const finalizadas = [];
            if (isEditMode && aulaId) {
                const aula = aulasParaConfirmar[0];
                const dtInicioIso = dayjs(aula.dataInicio).isValid() ? dayjs(aula.dataInicio).toISOString() : new Date(aula.dataInicio).toISOString();
                const dtFimIso = dayjs(aula.dataFim).isValid() ? dayjs(aula.dataFim).toISOString() : new Date(aula.dataFim).toISOString();

                const finalHorarioSlot = Array.isArray(aula.horarioSlotString) 
                    ? aula.horarioSlotString[0] 
                    : (aula.horarioSlotString || '');

                const finalTipoAtividade = tipoEntrada || (aula.isProva ? 'prova' : (aula.isRevisao ? 'revisao' : (aula.tipoAtividade || 'aula')));

                const finalData = {
                    assunto: aula.assunto,
                    tipo_atividade: finalTipoAtividade,
                    laboratorio: aula.laboratorioSelecionado || aula.laboratorio,
                    horario_slot: finalHorarioSlot,
                    data_inicio: dtInicioIso,
                    data_fim: dtFimIso,
                    status: aula.status || 'aprovada',
                    proposto_por_uid: getValidUid(aula.propostoPorUid || currentUser?.uid || userInfo?.uid),
                    proposto_por_nome: aula.propostoPorNome || userInfo?.nome || currentUser?.displayName || '',
                    tipo_revisao_label: finalTipoAtividade === 'revisao' ? aula.tipoRevisaoLabel : null,
                    liga: aula.liga || null,
                    observacoes: aula.observacoes || null,
                    materiais: aula.materiais || null,
                    professor_id: aula.professorId || null,
                    professor_nome: aula.professorNome || null,
                    updated_at: new Date().toISOString()
                };
                const { error } = await supabase.from('aulas').update(finalData).eq('id', aulaId);
                if (error) {
                    if (error.code === '23505' || error.message?.includes('duplicate key')) {
                        setSnackbarMessage('⚠️ Conflito de Agendamento: Já existe uma aula ou proposta para este laboratório, data e horário.');
                        setSnackbarSeverity('warning');
                        setOpenSnackbar(true);
                        return;
                    }
                    if (error.code === '23503' || error.message?.includes('violates foreign key constraint')) {
                        const { error: retryErr } = await supabase.from('aulas').update({ ...finalData, proposto_por_uid: null }).eq('id', aulaId);
                        if (retryErr) throw retryErr;
                    } else {
                        throw error;
                    }
                }

                await registrarLogEdicao({ ...aula, title: aula.assunto }, userInfo || { uid: currentUser?.uid }, 'aulas');

                // Atualizar relacionamento de cursos na edição
                if (aula.cursos) {
                    await supabase.from('aula_cursos').delete().eq('aula_id', aulaId);
                    if (aula.cursos.length > 0) {
                        await supabase.from('aula_cursos').insert(
                            aula.cursos.map(curso => ({ aula_id: aulaId, curso }))
                        );
                    }
                }
                finalizadas.push({ ...aula, id: aulaId });
            } else {
                const contagemPorSlot = {};
                aulasParaConfirmar.forEach((a) => {
                    const dtIso = dayjs(a.dataInicio).isValid() ? dayjs(a.dataInicio).toISOString() : new Date(a.dataInicio).toISOString();
                    const sl = Array.isArray(a.horarioSlotString) ? a.horarioSlotString[0] : (a.horarioSlotString || '');
                    const k = `${dtIso}|${sl}`;
                    contagemPorSlot[k] = (contagemPorSlot[k] || 0) + 1;
                });
                const grupoPorSlot = {};
                Object.entries(contagemPorSlot).forEach(([k, qtd]) => {
                    if (qtd > 1) {
                        grupoPorSlot[k] = (typeof crypto !== 'undefined' && crypto.randomUUID)
                            ? crypto.randomUUID()
                            : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
                                const r = (Math.random() * 16) | 0;
                                return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
                            });
                    }
                });

                for (const aula of aulasParaConfirmar) {
                    const dtInicioIso = dayjs(aula.dataInicio).isValid() ? dayjs(aula.dataInicio).toISOString() : new Date(aula.dataInicio).toISOString();
                    const dtFimIso = dayjs(aula.dataFim).isValid() ? dayjs(aula.dataFim).toISOString() : new Date(aula.dataFim).toISOString();

                    const finalHorarioSlot = Array.isArray(aula.horarioSlotString) 
                        ? aula.horarioSlotString[0] 
                        : (aula.horarioSlotString || '');

                    const finalTipoAtividade = tipoEntrada || (aula.isProva ? 'prova' : (aula.isRevisao ? 'revisao' : (aula.tipoAtividade || 'aula')));

                    const finalData = {
                        assunto: aula.assunto,
                        tipo_atividade: finalTipoAtividade,
                        laboratorio: aula.laboratorioSelecionado || aula.laboratorio,
                        horario_slot: finalHorarioSlot,
                        data_inicio: dtInicioIso,
                        data_fim: dtFimIso,
                        status: aula.status,
                        grupo_id: grupoPorSlot[`${dtInicioIso}|${finalHorarioSlot}`] || null,
                        proposto_por_uid: getValidUid(aula.propostoPorUid || currentUser?.uid || userInfo?.uid),
                        proposto_por_nome: aula.propostoPorNome || userInfo?.nome || currentUser?.displayName || '',
                        tipo_revisao_label: finalTipoAtividade === 'revisao' ? aula.tipoRevisaoLabel : null,
                        liga: aula.liga || null,
                        observacoes: aula.observacoes || null,
                        materiais: aula.materiais || null,
                        professor_id: aula.professorId || null,
                        professor_nome: aula.professorNome || null,
                    };
                    let { data: novaAula, error } = await supabase.from('aulas').insert([finalData]).select().single();
                    if (error) {
                        if (error.code === '23505' || error.message?.includes('duplicate key')) {
                            setSnackbarMessage('⚠️ Conflito: Já existe um agendamento (aprovado ou pendente) registrado para este laboratório, data e horário.');
                            setSnackbarSeverity('warning');
                            setOpenSnackbar(true);
                            return;
                        }
                        if (error.code === '23503' || error.message?.includes('violates foreign key constraint')) {
                            const { data: retryAula, error: retryErr } = await supabase.from('aulas').insert([{ ...finalData, proposto_por_uid: null }]).select().single();
                            if (retryErr) throw retryErr;
                            novaAula = retryAula;
                        } else {
                            throw error;
                        }
                    }

                    if (aula.cursos && aula.cursos.length > 0) {
                        await supabase.from('aula_cursos').insert(
                            aula.cursos.map(curso => ({ aula_id: novaAula.id, curso }))
                        );
                    }

                    finalizadas.push({ ...aula, id: novaAula.id });
                }
            }

            // Auto-rejeita propostas pendentes que colidiram com as aulas aprovadas criadas
            const pendentesRejeitadasTotal = [];
            for (const aula of finalizadas) {
                if (aula.status === 'aprovada') {
                    const rejeitadas = await autoRejeitarPendentesConflitantes({
                        laboratorioSelecionado: aula.laboratorioSelecionado || aula.laboratorio,
                        dataInicio: aula.dataInicio,
                        dataFim: aula.dataFim,
                        horarioSlotString: aula.horarioSlotString,
                        assuntoAgendamento: aula.assunto,
                        idAgendamentoIgnorar: aula.id
                    });
                    if (rejeitadas && rejeitadas.length > 0) {
                        pendentesRejeitadasTotal.push(...rejeitadas.map(r => r.id));
                    }
                }
            }



            // Atualiza imediatamente a ocupação local para refletir os novos agendamentos sem requerer navegação de data
            if (formData.dataInicio && dayjs(formData.dataInicio).isValid()) {
                const novasAulasFormatadas = finalizadas.map(a => ({
                    ...a,
                    dataInicio: a.dataInicio ? dayjs(a.dataInicio).toISOString() : null,
                    laboratorioSelecionado: a.laboratorioSelecionado || a.laboratorio,
                    horarioSlotString: a.horarioSlotString
                }));

                setAulasDoMesState(prev => {
                    const semRejeitadas = prev.filter(item => !pendentesRejeitadasTotal.includes(item.id));
                    return [...semRejeitadas, ...novasAulasFormatadas];
                });
            }

            setRefreshDisp(v => v + 1);

            setSnackbarMessage(isEditMode ? 'Aula atualizada com sucesso!' : 'Aula(s) proposta(s) com sucesso!');
            setSnackbarSeverity('success');
            setOpenSnackbar(true);
            if (onSuccess) onSuccess();
            else if (!isEditMode) setOpenKeepDataDialog(true);
        } catch (error) {
            console.error("Erro no envio do agendamento:", error, JSON.stringify(error, null, 2));
            const msg = error?.message || error?.details || 'Erro ao salvar agendamento.';
            setSnackbarMessage(`Erro ao salvar agendamento: ${msg}`);
            setSnackbarSeverity('error');
            setOpenSnackbar(true);
        } finally {
            setLoadingSubmit(false);
        }
    };

    const handleKeepData = (keep) => {
        setOpenKeepDataDialog(false);
        if (!keep) {
            navigate('/calendario');
        } else {
            // Limpa o horário e os laboratórios específicos selecionados, mantendo o tipo do laboratório para nova escolha
            setFormData(prev => ({
                ...prev,
                horarioSlotString: [],
                dynamicLabs: prev.dynamicLabs.map(lab => ({
                    ...lab,
                    laboratorios: []
                }))
            }));
            setRefreshDisp(v => v + 1);
        }
    };

    const handleCloseSnackbar = () => setOpenSnackbar(false);

    return (
        <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="pt-br">
            <Container maxWidth="md">
                <Paper
                    elevation={isDarkMode ? 4 : 2}
                    sx={{
                        p: { xs: 2.5, sm: 4 },
                        my: isModal ? 0 : 3,
                        borderRadius: 3,
                        bgcolor: theme.palette.background.paper,
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        border: tipoEntrada === 'revisao'
                            ? `3px solid ${isDarkMode ? '#ce93d8' : '#7b1fa2'}`
                            : tipoEntrada === 'prova'
                            ? `3px solid ${isDarkMode ? '#ff9800' : '#e65100'}`
                            : `1px solid ${theme.palette.divider}`,
                        boxShadow: tipoEntrada === 'revisao'
                            ? `0 0 24px ${alpha('#7b1fa2', isDarkMode ? 0.5 : 0.25)}`
                            : tipoEntrada === 'prova'
                            ? `0 0 24px ${alpha('#e65100', isDarkMode ? 0.5 : 0.25)}`
                            : undefined
                    }}
                >
                    {/* Barra de destaque no topo da moldura */}
                    {tipoEntrada === 'revisao' && (
                        <Box sx={{ bgcolor: isDarkMode ? '#7b1fa2' : '#7b1fa2', color: '#fff', py: 0.75, px: 2, borderRadius: 2, textAlign: 'center', fontWeight: 'bold', fontSize: '0.85rem', letterSpacing: 0.5, textTransform: 'uppercase', mb: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, boxShadow: 2 }}>
                            <MenuBookIcon fontSize="small" /> MODO REVISÃO / REFORÇO ATIVO
                        </Box>
                    )}
                    {tipoEntrada === 'prova' && (
                        <Box sx={{ bgcolor: isDarkMode ? '#e65100' : '#d32f2f', color: '#fff', py: 0.75, px: 2, borderRadius: 2, textAlign: 'center', fontWeight: 'bold', fontSize: '0.85rem', letterSpacing: 0.5, textTransform: 'uppercase', mb: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, boxShadow: 2 }}>
                            <AssignmentIcon fontSize="small" /> MODO PROVA / AVALIAÇÃO ATIVO
                        </Box>
                    )}
                <Box sx={{ textAlign: 'center', mb: 3, mt: isModal ? 0 : 4 }}>
                    <Typography variant="h4" component="h1" gutterBottom sx={{ color: theme.palette.text.primary, fontWeight: 'bold', mb: 1 }}>
                        {formTitle || (isEditMode ? "Editar Atividade" : (isCoordenador ? "Agendar Atividade" : "Propor Atividade"))}
                    </Typography>

                    {!isEditMode && bannerRascunhoVisivel && (
                        <Alert
                            severity="info"
                            sx={{ mb: 2 }}
                            action={
                                <Box display="flex" gap={1}>
                                    <Button
                                        color="info"
                                        size="small"
                                        variant="contained"
                                        onClick={() => {
                                            handleRestaurarRascunhoLocal();
                                            setBannerRascunhoVisivel(false);
                                        }}
                                    >
                                        Continuar
                                    </Button>
                                    <Button
                                        color="inherit"
                                        size="small"
                                        onClick={() => {
                                            try { localStorage.removeItem('cronolab_rascunho_proposta'); } catch {}
                                            setBannerRascunhoVisivel(false);
                                        }}
                                    >
                                        Descartar
                                    </Button>
                                </Box>
                            }
                        >
                            Você tem um rascunho não enviado salvo. Deseja continuar de onde parou?
                        </Alert>
                    )}

                    {!isEditMode && (
                        <Box display="flex" justifyContent="center" gap={1.5} flexWrap="wrap" sx={{ mb: 2 }}>
                            <Button
                                size="small"
                                variant="outlined"
                                color="primary"
                                onClick={handleRepetirUltimaProposta}
                            >
                                🔄 Repetir Última Proposta
                            </Button>
                            {localStorage.getItem('cronolab_rascunho_proposta') && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="info"
                                    onClick={handleRestaurarRascunhoLocal}
                                >
                                    💾 Restaurar Rascunho Salvo
                                </Button>
                            )}
                            <Button
                                size="small"
                                variant="outlined"
                                color="secondary"
                                disabled={!formData.assunto?.trim()}
                                onClick={() => {
                                    setTemplateNome(formData.assunto.trim());
                                    setTemplateDialogOpen(true);
                                }}
                            >
                                ⭐ Salvar como Modelo
                            </Button>
                        </Box>
                    )}

                    {!isEditMode && templatesAula.length > 0 && (
                        <Box display="flex" justifyContent="center" alignItems="center" gap={0.75} flexWrap="wrap" sx={{ mb: 2 }}>
                            <Typography variant="caption" color="text.secondary" fontWeight={700}>
                                Modelos:
                            </Typography>
                            {templatesAula.map((tpl) => (
                                <Chip
                                    key={tpl.id}
                                    size="small"
                                    color="secondary"
                                    variant="outlined"
                                    label={tpl.nome}
                                    onClick={() => {
                                        if (tpl.tipoEntrada) setTipoEntrada(tpl.tipoEntrada);
                                        setFormData((prev) => ({
                                            ...prev,
                                            assunto: tpl.assunto || prev.assunto,
                                            cursos: tpl.cursos || prev.cursos,
                                            materiais: tpl.materiais || prev.materiais,
                                            observacoes: tpl.observacoes || prev.observacoes,
                                            tipoAtividade: tpl.tipoAtividade || prev.tipoAtividade,
                                        }));
                                    }}
                                    onDelete={() => {
                                        const next = templatesAula.filter((x) => x.id !== tpl.id);
                                        setTemplatesAula(next);
                                        localStorage.setItem('cronolab_templates_aula', JSON.stringify(next));
                                    }}
                                />
                            ))}
                        </Box>
                    )}

                    <Dialog open={templateDialogOpen} onClose={() => setTemplateDialogOpen(false)} maxWidth="xs" fullWidth>
                        <DialogTitle>Salvar Modelo de Aula</DialogTitle>
                        <DialogContent>
                            <TextField
                                autoFocus
                                fullWidth
                                size="small"
                                label="Nome do modelo"
                                value={templateNome}
                                onChange={(e) => setTemplateNome(e.target.value)}
                                sx={{ mt: 1 }}
                            />
                        </DialogContent>
                        <DialogActions>
                            <Button onClick={() => setTemplateDialogOpen(false)}>Cancelar</Button>
                            <Button
                                variant="contained"
                                disabled={!templateNome.trim()}
                                onClick={() => {
                                    const novo = {
                                        id: String(Date.now()),
                                        nome: templateNome.trim(),
                                        tipoEntrada,
                                        assunto: formData.assunto,
                                        cursos: formData.cursos,
                                        materiais: formData.materiais,
                                        observacoes: formData.observacoes,
                                        tipoAtividade: formData.tipoAtividade,
                                    };
                                    const next = [...templatesAula, novo];
                                    setTemplatesAula(next);
                                    localStorage.setItem('cronolab_templates_aula', JSON.stringify(next));
                                    setTemplateDialogOpen(false);
                                }}
                            >
                                Salvar
                            </Button>
                        </DialogActions>
                    </Dialog>

                    <Box sx={{ mt: 1 }}>
                        {tipoEntrada === 'revisao' && (
                            <Chip icon={<MenuBookIcon />} label="MODO REVISÃO / REFORÇO ATIVO" color="secondary" sx={{ fontWeight: 'bold', fontSize: '0.8rem', py: 1.5, px: 1, boxShadow: 1 }} />
                        )}
                        {tipoEntrada === 'prova' && (
                            <Chip icon={<AssignmentIcon />} label="MODO PROVA / AVALIAÇÃO ATIVO" color="error" sx={{ fontWeight: 'bold', fontSize: '0.8rem', py: 1.5, px: 1, boxShadow: 1 }} />
                        )}
                        {tipoEntrada === 'aula' && (
                            <Chip label="📅 MODO AULA NORMAL" color="primary" variant="outlined" sx={{ fontWeight: 'bold', fontSize: '0.8rem' }} />
                        )}
                    </Box>
                </Box>

                {/* ── Seletor de tipo de agendamento ── */}
                <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
                    <ToggleButtonGroup
                        value={tipoEntrada}
                        exclusive
                        onChange={(_, v) => { if (v) setTipoEntrada(v); }}
                        size="large"
                        sx={{ bgcolor: theme.palette.background.paper, boxShadow: 1, borderRadius: 2 }}
                    >
                        <ToggleButton
                            value="aula"
                            sx={{
                                px: 3, gap: 1, fontWeight: 'bold',
                                color: theme.palette.text.secondary,
                                '&.Mui-selected': {
                                    bgcolor: isDarkMode ? alpha(theme.palette.primary.main, 0.25) : '#e3f2fd',
                                    color: isDarkMode ? theme.palette.primary.light : '#1976d2',
                                    borderColor: theme.palette.primary.main
                                }
                            }}
                        >
                            📅 Aula Normal
                        </ToggleButton>
                        <ToggleButton
                            value="revisao"
                            sx={{
                                px: 3, gap: 1, fontWeight: 'bold',
                                color: theme.palette.text.secondary,
                                '&.Mui-selected': {
                                    bgcolor: isDarkMode ? alpha('#ab47bc', 0.25) : '#f3e5f5',
                                    color: isDarkMode ? '#ce93d8' : '#7b1fa2',
                                    borderColor: isDarkMode ? '#ce93d8' : '#7b1fa2'
                                }
                            }}
                        >
                            <MenuBookIcon fontSize="small" /> Revisão / Reforço
                        </ToggleButton>
                        <ToggleButton
                            value="prova"
                            sx={{
                                px: 3, gap: 1, fontWeight: 'bold',
                                color: theme.palette.text.secondary,
                                '&.Mui-selected': {
                                    bgcolor: isDarkMode ? alpha('#f44336', 0.25) : '#ffebee',
                                    color: isDarkMode ? '#ef5350' : '#c62828',
                                    borderColor: isDarkMode ? '#ef5350' : '#c62828'
                                }
                            }}
                        >
                            <AssignmentIcon fontSize="small" /> Prova
                        </ToggleButton>
                    </ToggleButtonGroup>
                </Box>

                {/* Card Informativo do Modo Selecionado */}
                {tipoEntrada === 'revisao' && (
                    <Paper
                        elevation={2}
                        sx={{
                            p: 2.5, mb: 3,
                            background: isDarkMode
                                ? 'linear-gradient(135deg, rgba(123, 31, 162, 0.25) 0%, rgba(94, 53, 177, 0.25) 100%)'
                                : 'linear-gradient(135deg, #f3e5f5 0%, #ede7f6 100%)',
                            borderLeft: `6px solid ${isDarkMode ? '#ce93d8' : '#7b1fa2'}`,
                            borderRadius: 2
                        }}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                            <MenuBookIcon sx={{ color: isDarkMode ? '#ce93d8' : '#7b1fa2', fontSize: 28 }} />
                            <Typography variant="h6" sx={{ color: isDarkMode ? '#e1bee7' : '#4a148c', fontWeight: 'bold' }}>
                                Modo Revisão / Reforço Ativo
                            </Typography>
                        </Box>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                            Este agendamento é específico para sessões de estudo, revisão de conteúdos ou aulas práticas extras.
                        </Typography>
                        <Box component="ul" sx={{ m: 0, pl: 2.5, fontSize: '0.85rem', color: isDarkMode ? '#e1bee7' : '#4a148c' }}>
                            <li>Permite classificar o tipo de revisão (Pré-Prova, Reforço, Prática Extra, Monitoria).</li>
                            <li>Permite registrar o professor/monitor responsável pela condução.</li>
                            <li>Notificação no sistema ativada para Revisão.</li>
                        </Box>
                    </Paper>
                )}

                {tipoEntrada === 'prova' && (
                    <Paper
                        elevation={2}
                        sx={{
                            p: 2.5, mb: 3,
                            background: isDarkMode
                                ? 'linear-gradient(135deg, rgba(230, 81, 0, 0.25) 0%, rgba(198, 40, 40, 0.25) 100%)'
                                : 'linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%)',
                            borderLeft: `6px solid ${isDarkMode ? '#ff9800' : '#e65100'}`,
                            borderRadius: 2
                        }}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                            <AssignmentIcon sx={{ color: isDarkMode ? '#ff9800' : '#e65100', fontSize: 28 }} />
                            <Typography variant="h6" sx={{ color: isDarkMode ? '#ffb74d' : '#e65100', fontWeight: 'bold' }}>
                                Modo Prova / Avaliação Ativo
                            </Typography>
                        </Box>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                            Este agendamento é sinalizado como avaliação presencial oficial no laboratório.
                        </Typography>
                        <Box component="ul" sx={{ m: 0, pl: 2.5, fontSize: '0.85rem', color: isDarkMode ? '#ffcc80' : '#bf360c' }}>
                            <li>Agendamento com destaque de prioridade no cronograma geral dos laboratórios.</li>
                            <li>Identificado em relatórios para alocação preferencial de equipamentos e insumos.</li>
                            <li>Sinalização destacada no sistema para toda a equipe.</li>
                        </Box>
                    </Paper>
                )}

                {tipoEntrada === 'aula' && (
                    <Paper
                        elevation={0}
                        sx={{
                            p: 2, mb: 3,
                            bgcolor: isDarkMode ? alpha(theme.palette.primary.main, 0.15) : '#f4f6f8',
                            borderLeft: `4px solid ${theme.palette.primary.main}`,
                            borderRadius: 2
                        }}
                    >
                        <Typography variant="subtitle2" color="primary" fontWeight="bold">
                            📅 Modo Aula Normal
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                            Agendamento padrão de aula regular de disciplinas da grade curricular.
                        </Typography>
                    </Paper>
                )}

                <form onSubmit={(e) => {
                    e.preventDefault();
                    if (ocupacaoErro) {
                        setSnackbarMessage('Não foi possível verificar a ocupação dos laboratórios no banco. Tente novamente.');
                        setSnackbarSeverity('error');
                        setOpenSnackbar(true);
                        return;
                    }
                    prepareAndConfirm();
                }}>
                    <Grid container spacing={3} justifyContent="center">
                        <Grid item xs={12} md={6}>
                            <Paper
                                elevation={3}
                                sx={{
                                    p: 3,
                                    borderLeft: `5px solid ${
                                        tipoEntrada === 'revisao'
                                            ? (isDarkMode ? '#ce93d8' : '#7b1fa2')
                                            : tipoEntrada === 'prova'
                                            ? (isDarkMode ? '#ff9800' : '#e65100')
                                            : theme.palette.primary.main
                                    }`,
                                    height: '100%'
                                }}
                            >
                                <Typography variant="h6" gutterBottom>1. Detalhes da {tipoEntrada === 'revisao' ? 'Revisão' : (tipoEntrada === 'prova' ? 'Prova / Avaliação' : 'Atividade')}</Typography>
                                <TextField fullWidth autoFocus label="Assunto da Aula *" name="assunto" value={formData.assunto} onChange={handleChange} error={!!errors.assunto} helperText={errors.assunto} sx={{ mb: 2 }} />
                                
                                <Autocomplete
                                    multiple
                                    id="cursos-autocomplete"
                                    options={LISTA_CURSOS_CONSTANTS}
                                    getOptionLabel={(option) => option.label || option}
                                    isOptionEqualToValue={(option, value) => option.value === value.value || option.value === value}
                                    value={formData.cursos.map(val => {
                                        return LISTA_CURSOS_CONSTANTS.find(c => c.value === val) || val;
                                    })}
                                    onChange={(event, newValue) => {
                                        const values = newValue.map(item => item.value || item);
                                        setFormData(prev => ({ ...prev, cursos: values }));
                                    }}
                                    renderInput={(params) => (
                                        <TextField 
                                            {...params} 
                                            label="Curso(s) *" 
                                            placeholder={formData.cursos.length === 0 ? "Selecione..." : ""}
                                            error={!!errors.cursos} 
                                            helperText={errors.cursos} 
                                        />
                                    )}
                                    renderTags={(value, getTagProps) =>
                                        value.map((option, index) => {
                                            const label = option.label || option;
                                            const { key, ...tagProps } = getTagProps({ index });
                                            return (
                                                <Chip key={key} variant="outlined" label={label} {...tagProps} size="small" />
                                            );
                                        })
                                    }
                                    sx={{ mb: 2 }}
                                />

                                <TextField fullWidth label="Observações" name="observacoes" value={formData.observacoes} onChange={handleChange} multiline rows={3} />

                                <TextField
                                    fullWidth
                                    label="Materiais de Bancada (uso interno da equipe)"
                                    name="materiais"
                                    value={formData.materiais}
                                    onChange={handleChange}
                                    multiline
                                    rows={2}
                                    placeholder="Ex.: Lâminas de histologia, microscópios ópticos, kit de sutura..."
                                    sx={{ mt: 2 }}
                                />

                                {/* Campos extras — só aparecem quando for revisão */}
                                <Autocomplete
                                    freeSolo
                                    options={professoresAtivos}
                                    getOptionLabel={(option) => (typeof option === 'string' ? option : option?.nome || '')}
                                    value={
                                        professoresAtivos.find((p) => p.id === formData.professorId) ||
                                        formData.professorNome ||
                                        null
                                    }
                                    onChange={async (_, newValue) => {
                                        if (!newValue) {
                                            setFormData((p) => ({ ...p, professorId: null, professorNome: '' }));
                                            return;
                                        }
                                        if (typeof newValue === 'string') {
                                            const nomeTrim = newValue.trim();
                                            if (!nomeTrim) return;
                                            try {
                                                if (isCoordenador) {
                                                    const { data, error } = await supabase.rpc('criar_professor', { p_nome: nomeTrim });
                                                    if (!error && data) {
                                                        await refetchProfessores();
                                                        setFormData((p) => ({ ...p, professorId: data.id, professorNome: data.nome }));
                                                        return;
                                                    }
                                                } else {
                                                    const sugerido = await sugerirProfessor(nomeTrim);
                                                    setFormData((p) => ({ ...p, professorId: sugerido?.id || null, professorNome: nomeTrim }));
                                                    setSnackbarMessage(`Professor "${nomeTrim}" sugerido para aprovação da coordenação.`);
                                                    setSnackbarSeverity('info');
                                                    setOpenSnackbar(true);
                                                    return;
                                                }
                                            } catch (err) {
                                                console.warn('Fallback nome professor:', err);
                                            }
                                            setFormData((p) => ({ ...p, professorId: null, professorNome: nomeTrim }));
                                        } else {
                                            setFormData((p) => ({ ...p, professorId: newValue.id, professorNome: newValue.nome }));
                                        }
                                    }}
                                    renderInput={(params) => (
                                        <TextField
                                            {...params}
                                            label="Professor responsável (opcional)"
                                            placeholder={isCoordenador ? 'Selecione ou digite para cadastrar' : 'Selecione ou digite para sugerir'}
                                            size="small"
                                            sx={{ mt: 2 }}
                                        />
                                    )}
                                />

                                <Collapse in={tipoEntrada === 'revisao'}>
                                    <Box
                                        sx={{
                                            mt: 2.5, p: 2,
                                            bgcolor: isDarkMode ? alpha('#ab47bc', 0.15) : '#faf5fb',
                                            border: `1px solid ${isDarkMode ? 'rgba(206, 147, 216, 0.3)' : '#ce93d8'}`,
                                            borderRadius: 2
                                        }}
                                    >
                                        <Typography variant="subtitle2" sx={{ color: isDarkMode ? '#ce93d8' : '#7b1fa2', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 0.5, mb: 1.5 }}>
                                            <MenuBookIcon fontSize="small" /> Classificação da Revisão
                                        </Typography>
                                        <FormControl fullWidth sx={{ mb: 2 }}>
                                            <InputLabel>Tipo de Revisão</InputLabel>
                                            <Select
                                                value={formData.tipoRevisao}
                                                onChange={(e) => setFormData(p => ({ ...p, tipoRevisao: e.target.value }))}
                                                label="Tipo de Revisão"
                                            >
                                                {TIPOS_REVISAO.map(t => (
                                                    <MenuItem key={t.value} value={t.value}>
                                                        {t.icon} {t.label}
                                                    </MenuItem>
                                                ))}
                                            </Select>
                                        </FormControl>
                                        <TextField
                                            fullWidth
                                            label="Professor responsável (opcional)"
                                            value={formData.professorRevisao}
                                            onChange={(e) => setFormData(p => ({ ...p, professorRevisao: e.target.value }))}
                                            placeholder="Nome do professor que vai conduzir"
                                            size="small"
                                        />
                                    </Box>
                                </Collapse>
                            </Paper>
                        </Grid>

                        {/* ── SEÇÃO 2: Data e Horário (livre para buscar horário antes dos detalhes) ── */}
                        <Grid item xs={12} md={6}>
                            <Paper elevation={3} sx={{ p: 3, borderLeft: '5px solid #4caf50', height: '100%' }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                                    <Typography variant="h6" gutterBottom sx={{ mb: 0 }}>2. Data e Horário</Typography>
                                </Box>
                                <Grid container spacing={2}>
                                    <Grid item xs={12} sm={6}>
                                        <DatePicker
                                            label="Data da Aula *"
                                            value={formData.dataInicio}
                                            onChange={(newValue) => {
                                                setFormData(prev => ({
                                                    ...prev,
                                                    dataInicio: newValue,
                                                    horarioSlotString: []
                                                }));
                                                if (errors.dataInicio) setErrors(prev => ({ ...prev, dataInicio: null }));
                                            }}
                                            shouldDisableDate={isDayBlocked}
                                            slotProps={{
                                                textField: { fullWidth: true, error: !!errors.dataInicio, helperText: errors.dataInicio },
                                                day: {
                                                    sx: (day) => {
                                                        const dateObj = dayjs(day);
                                                        if (!dateObj.isValid()) return {};
                                                        if (isDayBlocked(dateObj)) return { backgroundColor: 'rgba(244, 67, 54, 0.25)', color: '#d32f2f', fontWeight: 'bold', pointerEvents: 'none', borderRadius: '50%' };
                                                        const dateStr = dateObj.format('YYYY-MM-DD');
                                                        if (diasTotalmenteOcupados.includes(dateStr)) return { backgroundColor: 'rgba(244, 67, 54, 0.2)', borderRadius: '50%' };
                                                        if (diasParcialmenteOcupados.includes(dateStr)) return { border: '1px solid #1976d2', borderRadius: '50%' };
                                                        return {};
                                                    }
                                                }
                                            }}
                                            onMonthChange={(newMonth) => setMesVisivel(newMonth)}
                                            loading={loadingCalendario}
                                        />
                                        {!isEditMode && (
                                            <FormControl fullWidth size="small" sx={{ mt: 1.5 }}>
                                                <InputLabel>Recorrência</InputLabel>
                                                <Select
                                                    value={semanasRecorrencia}
                                                    label="Recorrência"
                                                    onChange={(e) => setSemanasRecorrencia(Number(e.target.value))}
                                                >
                                                    <MenuItem value={1}>Aula única</MenuItem>
                                                    {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                                                        <MenuItem key={n} value={n}>Semanal ({n} semanas)</MenuItem>
                                                    ))}
                                                </Select>
                                            </FormControl>
                                        )}
                                    </Grid>
                                    <Grid item xs={12} sm={6}>
                                        <FormControl fullWidth size="small" error={!!errors.horarioSlotString} disabled={!formData.dataInicio} sx={{ minWidth: { xs: '100%', sm: 160 } }}>
                                            <InputLabel shrink notched>{isEditMode ? 'Horário *' : 'Horário(s) *'}</InputLabel>
                                            {ocupacaoErro && (
                                    <Alert severity="error" sx={{ mb: 1.5 }}>
                                        Não foi possível verificar a ocupação no banco de dados. Recarregue ou aguarde antes de confirmar.
                                    </Alert>
                                )}
                                {isEditMode ? (
                                                /* EDIÇÃO: select simples, 1 horário */
                                                <Select
                                                    name="horarioSlotString"
                                                    value={formData.horarioSlotString[0] || ''}
                                                    onChange={(e) => setFormData(prev => ({ ...prev, horarioSlotString: [e.target.value] }))}
                                                    input={<OutlinedInput notched label="Horário *" />}
                                                >
                                                    {BLOCOS_HORARIO.map((bloco) => {
                                                        const info = infoOcupacao[bloco.value];
                                                        const isOccupied = info && (info.status === 'aprovada' || info.status === 'evento');
                                                        const isPending = info && info.status === 'pendente';
                                                        const textLabel = info ? (typeof info === 'string' ? info : info.assunto) : '';
                                                        return (
                                                            <MenuItem key={bloco.value} value={bloco.value} disabled={isOccupied} sx={isOccupied ? { opacity: 0.9 } : isPending ? { bgcolor: 'rgba(255, 152, 0, 0.08)' } : {}}>
                                                                <Box>
                                                                    <Typography variant="body1">{bloco.label}</Typography>
                                                                    {isOccupied && (
                                                                        <Typography variant="caption" color="error" display="block">
                                                                            🚫 Ocupado: {textLabel}
                                                                        </Typography>
                                                                    )}
                                                                    {isPending && (
                                                                        <Typography variant="caption" sx={{ color: '#ed6c02', fontWeight: 'bold' }} display="block">
                                                                            ⏳ Proposta Pendente: {textLabel}
                                                                        </Typography>
                                                                    )}
                                                                </Box>
                                                            </MenuItem>
                                                        );
                                                    })}
                                                </Select>
                                            ) : (
                                                /* CRIAÇÃO: select múltiplo */
                                                <Select
                                                    multiple
                                                    name="horarioSlotString"
                                                    value={formData.horarioSlotString}
                                                    onChange={handleChange}
                                                    input={<OutlinedInput notched label="Horário(s) *" />}
                                                    renderValue={(selected) => {
                                                        if (!selected || selected.length === 0) return <span style={{ opacity: 0.7 }}>Selecione o(s) horário(s)</span>;
                                                        return (
                                                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                                {selected.map((value) => (
                                                                    <Chip key={value} label={BLOCOS_HORARIO.find(b => b.value === value)?.label || value} size="small" />
                                                                ))}
                                                            </Box>
                                                        );
                                                    }}
                                                >
                                                    {BLOCOS_HORARIO.map((bloco) => {
                                                        const info = infoOcupacao[bloco.value];
                                                        const isOccupied = info && (info.status === 'aprovada' || info.status === 'evento');
                                                        const isPending = info && info.status === 'pendente';
                                                        const textLabel = info ? (typeof info === 'string' ? info : info.assunto) : '';
                                                        return (
                                                            <MenuItem key={bloco.value} value={bloco.value} disabled={isOccupied} sx={isOccupied ? { opacity: 0.9 } : isPending ? { bgcolor: 'rgba(255, 152, 0, 0.08)' } : {}}>
                                                                <Box>
                                                                    <Typography variant="body1">{bloco.label}</Typography>
                                                                    {isOccupied && (
                                                                        <Typography variant="caption" color="error" display="block">
                                                                            🚫 Ocupado: {textLabel}
                                                                        </Typography>
                                                                    )}
                                                                    {isPending && (
                                                                        <Typography variant="caption" sx={{ color: '#ed6c02', fontWeight: 'bold' }} display="block">
                                                                            ⏳ Proposta Pendente: {textLabel}
                                                                        </Typography>
                                                                    )}
                                                                </Box>
                                                            </MenuItem>
                                                        );
                                                    })}
                                                </Select>
                                            )}
                                            {errors.horarioSlotString && <FormHelperText>{errors.horarioSlotString}</FormHelperText>}
                                            {verificandoDisp && <CircularProgress size={20} sx={{ mt: 1 }} />}
                                        </FormControl>
                                    </Grid>
                                </Grid>

                                {/* Contexto rápido do dia no laboratório selecionado (Q18) */}
                                {formData.dataInicio && dayjs(formData.dataInicio).isValid() && (() => {
                                    const labsSel = formData.dynamicLabs.flatMap(l => l.laboratorios).filter(Boolean);
                                    if (labsSel.length === 0) return null;
                                    const dataStr = dayjs(formData.dataInicio).format('YYYY-MM-DD');
                                    const ocupadasNoDia = aulasDoMesState.filter((a) => {
                                        const dStr = toDataLocal(a.dataInicio);
                                        const labA = a.laboratorioSelecionado || a.laboratorio;
                                        return dStr === dataStr && labsSel.includes(labA) && ['aprovada', 'pendente'].includes(a.status || 'aprovada');
                                    });
                                    return (
                                        <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'action.hover' }}>
                                            <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 0.8 }}>
                                                🗓️ Contexto de {dayjs(formData.dataInicio).format('DD/MM/YYYY')} em {labsSel.join(', ')}:
                                            </Typography>
                                            {ocupadasNoDia.length === 0 ? (
                                                <Typography variant="caption" color="success.main" fontWeight={600}>
                                                    ✅ Nenhum agendamento registrado neste dia.
                                                </Typography>
                                            ) : (
                                                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8 }}>
                                                    {ocupadasNoDia.map((a, idx) => (
                                                        <Chip
                                                            key={a.id || idx}
                                                            size="small"
                                                            color={a.status === 'pendente' ? 'warning' : 'default'}
                                                            variant="outlined"
                                                            label={`${Array.isArray(a.horarioSlotString) ? a.horarioSlotString.join(',') : (a.horarioSlotString || a.horarioSlot || '')} • ${a.assunto || 'Ocupado'}`}
                                                        />
                                                    ))}
                                                </Box>
                                            )}
                                        </Box>
                                    );
                                })()}

                                {/* Grade de Disponibilidade Informativa / Auxiliar */}
                                {formData.dataInicio && dayjs(formData.dataInicio).isValid() && (
                                    <Accordion sx={{ mt: 3 }} expanded={gradeAberta} onChange={() => setGradeAberta(!gradeAberta)}>
                                        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                                            <Typography variant="subtitle2" color="primary" fontWeight="bold">
                                                📊 Consulta de Grade de Disponibilidade ({dayjs(formData.dataInicio).format('DD/MM/YYYY')})
                                            </Typography>
                                        </AccordionSummary>
                                        <AccordionDetails>
                                            <GradeDisponibilidade
                                                aulas={aulasDoMesState}
                                                eventos={eventosDoMesState}
                                                dataFoco={dayjs(formData.dataInicio).format('YYYY-MM-DD')}
                                                tiposLab={formData.dynamicLabs.map(l => l.tipo).filter(Boolean)}
                                                horariosDestacados={Array.isArray(formData.horarioSlotString) ? formData.horarioSlotString : [formData.horarioSlotString].filter(Boolean)}
                                                labsDestacados={formData.dynamicLabs.flatMap(l => l.laboratorios).filter(Boolean)}
                                            />
                                        </AccordionDetails>
                                    </Accordion>
                                )}
                            </Paper>
                        </Grid>

                        {/* ── SEÇÃO 3: Seleção Múltipla de Laboratórios ── */}
                        <Grid xs={12}>
                            <Paper elevation={3} sx={{ p: 3, borderLeft: '5px solid #f50057', opacity: (!secaoDataCompleta && !isEditMode) ? 0.8 : 1 }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="h6" gutterBottom sx={{ mb: 0 }}>3. Laboratório(s)</Typography>
                                        {!secaoDataCompleta && !isEditMode && <LockIcon color="warning" />}
                                    </Box>
                                    {!isEditMode && bannerRascunhoVisivel && (
                        <Alert
                            severity="info"
                            sx={{ mb: 2 }}
                            action={
                                <Box display="flex" gap={1}>
                                    <Button
                                        color="info"
                                        size="small"
                                        variant="contained"
                                        onClick={() => {
                                            handleRestaurarRascunhoLocal();
                                            setBannerRascunhoVisivel(false);
                                        }}
                                    >
                                        Continuar
                                    </Button>
                                    <Button
                                        color="inherit"
                                        size="small"
                                        onClick={() => {
                                            try { localStorage.removeItem('cronolab_rascunho_proposta'); } catch {}
                                            setBannerRascunhoVisivel(false);
                                        }}
                                    >
                                        Descartar
                                    </Button>
                                </Box>
                            }
                        >
                            Você tem um rascunho não enviado salvo. Deseja continuar de onde parou?
                        </Alert>
                    )}

                    {!isEditMode && (
                                        <Tooltip title="Adicionar outro tipo de laboratório">
                                            <span>
                                                <IconButton onClick={handleAddLabField} color="primary" disabled={formData.dynamicLabs.length >= 5 || !secaoDataCompleta}>
                                                    <AddIcon />
                                                </IconButton>
                                            </span>
                                        </Tooltip>
                                    )}
                                </Box>
                                {!secaoDataCompleta && !isEditMode && (
                                    <Alert severity="warning" sx={{ mb: 2, mt: 1 }}>
                                        <strong>Seção bloqueada!</strong> Selecione uma data na Seção 2 para desbloquear a seleção de laboratórios.
                                    </Alert>
                                )}

                                {ocupacaoErro && (
                                    <Alert severity="error" sx={{ mb: 1.5 }}>
                                        Não foi possível verificar a ocupação no banco de dados. Recarregue ou aguarde antes de confirmar.
                                    </Alert>
                                )}
                                {isEditMode ? (
                                    <Grid container spacing={1} sx={{ mt: 0.5 }}>
                                        <Grid item xs={5}>
                                            <FormControl fullWidth size="small" sx={{ minWidth: 120 }}>
                                                <InputLabel shrink notched>Tipo *</InputLabel>
                                                <Select value={formData.dynamicLabs[0]?.tipo || ''} onChange={(e) => handleLabTipoChange(0, e.target.value)} input={<OutlinedInput notched label="Tipo *" />}>
                                                    {tiposLab.map(t => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
                                                </Select>
                                            </FormControl>
                                        </Grid>
                                        <Grid item xs={7}>
                                            <FormControl fullWidth size="small" sx={{ minWidth: 160 }}>
                                                <InputLabel shrink notched>Laboratório *</InputLabel>
                                                <Select value={formData.dynamicLabs[0]?.laboratorios[0] || ''} onChange={(e) => handleLabSelectionChange(0, [e.target.value])} input={<OutlinedInput notched label="Laboratório *" />}>
                                                    {labsAtivos.filter(l => l.tipo === formData.dynamicLabs[0]?.tipo).map(l => {
                                                        const itensOcup = ocupacaoPorLab.get(l.name.trim().toLowerCase()) || [];
                                                        const bloqueante = itensOcup.find(i => i.bloqueia);
                                                        return (
                                                            <MenuItem key={l.id} value={l.name} disabled={Boolean(bloqueante)}>
                                                                <Box display="flex" justifyContent="space-between" alignItems="center" width="100%" gap={1}>
                                                                    <Box>
                                                                        <Typography variant="body2">{l.name}</Typography>
                                                                        {bloqueante && (
                                                                            <Typography variant="caption" color="error.main" display="block">
                                                                                {bloqueante.titulo}{bloqueante.professor_nome ? ` · ${bloqueante.professor_nome}` : ''}
                                                                            </Typography>
                                                                        )}
                                                                    </Box>
                                                                    {bloqueante && <Chip label="Ocupado" color="error" size="small" variant="outlined" />}
                                                                </Box>
                                                            </MenuItem>
                                                        );
                                                    })}
                                                </Select>
                                            </FormControl>
                                        </Grid>
                                    </Grid>
                                ) : (
                                    formData.dynamicLabs.map((labSelection, index) => (
                                        <Grid container spacing={1} key={index} alignItems="center" sx={{ mb: 2 }}>
                                            <Grid item xs={5}>
                                                <FormControl fullWidth size="small" disabled={!secaoDataCompleta} sx={{ minWidth: 120 }}>
                                                    <InputLabel shrink notched>Tipo *</InputLabel>
                                                    <Select value={labSelection.tipo} onChange={(e) => handleLabTipoChange(index, e.target.value)} input={<OutlinedInput notched label="Tipo *" />}>
                                                        {tiposLab.map(t => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
                                                    </Select>
                                                </FormControl>
                                            </Grid>
                                            <Grid item xs={6}>
                                                <FormControl fullWidth size="small" disabled={!labSelection.tipo || !secaoDataCompleta || ocupacaoErro} sx={{ minWidth: 160 }}>
                                                    <InputLabel shrink notched>Laboratório(s) *</InputLabel>
                                                    <Select
                                                        multiple
                                                        value={labSelection.laboratorios || []}
                                                        onChange={(e) => handleLabSelectionChange(index, e.target.value)}
                                                        input={<OutlinedInput notched label="Laboratório(s) *" />}
                                                        renderValue={(selected) => (
                                                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                                {selected.map((value) => <Chip key={value} label={value} size="small" />)}
                                                            </Box>
                                                        )}
                                                    >
                                                        {labsAtivos.filter(l => l.tipo === labSelection.tipo).map(l => {
                                                            const st = statusLab(l.id);
                                                            const itensOcup = ocupacaoPorLab.get(l.name.trim().toLowerCase()) || [];
                                                            const bloqueante = itensOcup.find(i => i.bloqueia);
                                                            const pendente = itensOcup.find(i => i.origem === 'aula_pendente');
                                                            const isBlocked = st === 'ocupado' || Boolean(bloqueante);
                                                            const chipInfo = isBlocked
                                                                ? { label: 'Ocupado', color: 'error' }
                                                                : pendente
                                                                    ? { label: 'Pendente', color: 'warning' }
                                                                    : {
                                                                        livre: { label: 'Livre', color: 'success' },
                                                                        parcial: { label: 'Parcial', color: 'warning' },
                                                                        ocupado: { label: 'Ocupado', color: 'error' },
                                                                        indefinido: { label: '—', color: 'default' },
                                                                    }[st];
                                                            const detalheMotivo = bloqueante
                                                                ? `${bloqueante.titulo}${bloqueante.professor_nome ? ` · ${bloqueante.professor_nome}` : ''}`
                                                                : pendente
                                                                    ? `Proposta pendente: ${pendente.titulo}`
                                                                    : null;
                                                            return (
                                                                <MenuItem key={l.id} value={l.name} disabled={isBlocked}>
                                                                    <Box display="flex" justifyContent="space-between" alignItems="center" width="100%" gap={1}>
                                                                        <Box sx={{ minWidth: 0 }}>
                                                                            <Typography variant="body2" color={isBlocked ? 'text.disabled' : 'text.primary'}>{l.name}</Typography>
                                                                            {detalheMotivo && (
                                                                                <Typography variant="caption" color={isBlocked ? 'error.main' : 'warning.main'} noWrap display="block">
                                                                                    {detalheMotivo}
                                                                                </Typography>
                                                                            )}
                                                                        </Box>
                                                                        <Chip label={chipInfo.label} color={chipInfo.color} size="small" variant={!isBlocked && st === 'livre' ? 'filled' : 'outlined'} sx={{ fontSize: '0.65rem', minWidth: 62 }} />
                                                                    </Box>
                                                                </MenuItem>
                                                            );
                                                        })}
                                                    </Select>
                                                </FormControl>
                                            </Grid>
                                            <Grid item xs={1}>
                                                <IconButton size="small" onClick={() => handleRemoveLabField(index)} disabled={formData.dynamicLabs.length === 1 || !secaoDataCompleta}>
                                                    <DeleteIcon fontSize="small" />
                                                </IconButton>
                                            </Grid>
                                        </Grid>
                                    ))
                                )}
                            </Paper>
                        </Grid>
                        <Grid item xs={12} sx={{ mt: 2, mb: 2 }}>
                            <Paper
                                elevation={6}
                                sx={{
                                    position: 'sticky',
                                    bottom: 12,
                                    zIndex: 10,
                                    p: 2,
                                    borderRadius: 2.5,
                                    border: '1px solid',
                                    borderColor: 'divider',
                                    display: 'flex',
                                    flexDirection: { xs: 'column', sm: 'row' },
                                    alignItems: { xs: 'stretch', sm: 'center' },
                                    justifyContent: 'space-between',
                                    gap: 1.5,
                                    bgcolor: 'background.paper',
                                }}
                            >
                                <Typography variant="body2" color="text.secondary" noWrap>
                                    {(() => {
                                        const labsSel = formData.dynamicLabs.flatMap(g => g.laboratorios).filter(Boolean);
                                        const labTxt = labsSel.length > 0 ? (labsSel.length > 2 ? `${labsSel[0]} (+${labsSel.length - 1})` : labsSel.join(', ')) : 'Lab pendente';
                                        const dataTxt = formData.dataInicio ? dayjs(formData.dataInicio).format('DD/MM') : 'Data pendente';
                                        const recTxt = !isEditMode && semanasRecorrencia > 1 ? ` (${semanasRecorrencia}x semanal)` : '';
                                        const horaTxt = formData.horarioSlotString.length > 0 ? formData.horarioSlotString.join(', ') : 'Horário pendente';
                                        const cursoTxt = formData.cursos.length > 0 ? `${formData.cursos.length} curso(s)` : '0 cursos';
                                        return `${labTxt} • ${dataTxt}${recTxt} • ${horaTxt} • ${cursoTxt}`;
                                    })()}
                                </Typography>
                                <Box display="flex" justifyContent="flex-end" gap={1.5}>
                                    <Button variant="outlined" startIcon={<ArrowBack />} onClick={onCancel || (() => navigate('/calendario'))}>Voltar</Button>
                                    <Button type="submit" variant="contained" color="primary" size="large" disabled={loadingSubmit}>{loadingSubmit ? <CircularProgress size={24} /> : (isEditMode ? "Salvar Alterações" : (isCoordenador ? "Agendar Aula" : "Propor Aula"))}</Button>
                                </Box>
                            </Paper>
                        </Grid>
                    </Grid>
                </form>

                <DialogConfirmacao open={openConfirmModal} onClose={() => setOpenConfirmModal(false)} onConfirm={handleConfirmSave} title="Confirmar Agendamento" message={`Deseja confirmar o agendamento de ${aulasParaConfirmar.length} aula(s)?`} loading={loadingSubmit} />
                <Dialog open={openDuplicateDialog} onClose={() => setOpenDuplicateDialog(false)} maxWidth="sm" fullWidth>
                    <DialogTitle>Conflito de Horário</DialogTitle>
                    <DialogContent>
                        <Typography sx={{ mb: 1 }}>Alguns horários selecionados já possuem agendamentos. O que deseja fazer?</Typography>
                        <List>
                            {conflitos.map((c, i) => (
                                <ListItem key={i} divider>
                                    <ListItemText primary={`Conflito em ${c.novaAula.laboratorioSelecionado} às ${c.novaAula.horarioSlotString}`} secondary={`Existente: ${c.conflito.assunto}`} />
                                </ListItem>
                            ))}
                        </List>
                        {conflitos.length > 0 && (() => {
                            const primeiro = conflitos[0].novaAula;
                            const labAtual = (labsAtivos || []).find((l) => l.name === primeiro.laboratorioSelecionado);
                            const alternativasLabs = (labsAtivos || [])
                                .filter((l) =>
                                    l.name !== primeiro.laboratorioSelecionado &&
                                    (!labAtual?.tipo || l.tipo === labAtual.tipo) &&
                                    !ocupacaoPorLab?.[l.name]
                                )
                                .slice(0, 3);
                            if (alternativasLabs.length === 0) return null;
                            return (
                                <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
                                    <Typography variant="caption" fontWeight={700} display="block" sx={{ mb: 1 }}>
                                        💡 Laboratórios similares livres neste horário:
                                    </Typography>
                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                                        {alternativasLabs.map((alt) => (
                                            <Button
                                                key={alt.name}
                                                size="small"
                                                variant="outlined"
                                                onClick={() => {
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        dynamicLabs: [{ tipo: alt.tipo || '', laboratorios: [alt.name] }],
                                                    }));
                                                    setOpenDuplicateDialog(false);
                                                }}
                                            >
                                                Usar {alt.name}
                                            </Button>
                                        ))}
                                    </Box>
                                </Box>
                            );
                        })()}
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setOpenDuplicateDialog(false)}>Cancelar</Button>
                        <Button onClick={() => handleAulasComConflito(false)} color="primary">Manter só as sem conflito</Button>
                        <Button onClick={() => handleAulasComConflito(true)} color="error" variant="contained">
                            Substituir existentes (apaga {conflitos.length})
                        </Button>
                    </DialogActions>
                </Dialog>
                <Dialog open={openKeepDataDialog} onClose={() => handleKeepData(false)} maxWidth="sm" fullWidth>
                    <DialogTitle>Agendamento Realizado!</DialogTitle>
                    <DialogContent><Typography>Deseja manter os dados do formulário para realizar outro agendamento similar?</Typography></DialogContent>
                    <DialogActions><Button onClick={() => handleKeepData(false)}>Não, ir para o calendário</Button><Button onClick={() => handleKeepData(true)} variant="contained">Sim, manter dados</Button></DialogActions>
                </Dialog>
                <Snackbar open={openSnackbar} autoHideDuration={6000} onClose={handleCloseSnackbar}><Alert onClose={handleCloseSnackbar} severity={snackbarSeverity} sx={{ width: '100%' }}>{snackbarMessage}</Alert></Snackbar>
                </Paper>
            </Container>
        </LocalizationProvider>
    );
}

ProporAulaForm.propTypes = {
    userInfo: PropTypes.object,
    currentUser: PropTypes.object,
    initialDate: PropTypes.object,
    onSuccess: PropTypes.func,
    onCancel: PropTypes.func,
    isModal: PropTypes.bool,
    formTitle: PropTypes.string,
    aulaId: PropTypes.string
};

export default ProporAulaForm;