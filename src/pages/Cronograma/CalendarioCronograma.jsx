import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DndContext, PointerSensor, useSensor, useSensors, useDraggable, useDroppable } from '@dnd-kit/core';
import {
    Container, Typography, Box, CircularProgress, Alert, Paper, Grid,
    Button, IconButton, Tooltip, Collapse, FormControl, InputLabel,
    Select, MenuItem, OutlinedInput, Chip, TextField, Divider, Snackbar, Menu,
    Dialog, DialogTitle, DialogContent, DialogActions, DialogContentText,
    InputAdornment, Checkbox, Fade, useTheme,
    useMediaQuery, SwipeableDrawer, Badge, ToggleButton, ToggleButtonGroup, Tabs, Tab,
    ListItemIcon, ListItemText
} from '@mui/material';
import {
    ChevronLeft, ChevronRight, FilterList as FilterListIcon, Edit as EditIcon,
    Delete as DeleteIcon, MoreVert as MoreVertIcon, Add as AddIcon,
    EventNote as EventIcon, CalendarMonth as CalendarIcon, ClearAll as ClearAllIcon,
    CheckBox as CheckBoxIcon, CheckBoxOutlineBlank as CheckBoxOutlineBlankIcon,
    Close as CloseIcon, Block as BlockIcon, Search as SearchIcon, 
    Today as TodayIcon, ViewWeek as ViewWeekIcon, ExpandMore as ExpandMoreIcon,
    Schedule as ScheduleIcon, School as SchoolIcon, Share as ShareIcon
} from '@mui/icons-material';
import { LocalizationProvider, DatePicker } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import isBetween from 'dayjs/plugin/isBetween';

import { useLaboratorios } from '../../hooks/useLaboratorios';
import useAtalhos from '../../hooks/useAtalhos';
import { compartilharAulaWhatsApp, compartilharSemanaWhatsApp, compartilharSelecionadosWhatsApp } from '../../utils/compartilharWhatsApp';
import { supabase } from '../../supabaseConfig';
import { toast } from 'sonner';

import ProporAulaForm from '../../ProporAulaForm';
import ProporEventoForm from '../../ProporEventoForm';
import DialogConfirmacao from '../../components/DialogConfirmacao';
import QuickBookDialog from '../../components/QuickBookDialog';
import RaioXDiaDrawer from '../../components/RaioXDiaDrawer';
import { LISTA_CURSOS } from '../../constants/cursos';
import { CURSO_COLORS } from '../../constants/cursoColors';
import EventoCard from '../../components/EventoCard';
import GradeDisponibilidade from '../../components/GradeDisponibilidade';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { registrarLogExclusao, registrarLogEdicao } from '../../services/loggerService';

const BLOCOS_HORARIO = [
    { value: "07:00-09:10", label: "07:00 - 09:10" },
    { value: "09:30-12:00", label: "09:30 - 12:00" },
    { value: "13:00-15:10", label: "13:00 - 15:10" },
    { value: "15:30-18:00", label: "15:30 - 18:00" },
    { value: "18:30-20:10", label: "18:30 - 20:10" },
    { value: "20:30-22:00", label: "20:30 - 22:00" },
];

dayjs.locale('pt-br');
dayjs.extend(isBetween);

const TURNOS = ['Manhã', 'Tarde', 'Noite'];

const STORAGE_KEY_FILTROS = 'cronograma_filtros_v1';

const AulaCard = ({ aula, onEdit, onDelete, isCoordenador, isPublicViewer, isSelectionMode, isSelected, onToggleSelect }) => {
    const { porNome: labsPorNome } = useLaboratorios();
    const [expanded, setExpanded] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [anchorEl, setAnchorEl] = useState(null);
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'));
    const openMenu = Boolean(anchorEl);

    const handleMenuClick = (event) => { event.stopPropagation(); setAnchorEl(event.currentTarget); };

    const cursosNomes = useMemo(() => {
        if (!aula.cursos || !Array.isArray(aula.cursos)) return 'Nenhum curso';
        return aula.cursos.map(c => {
            if (typeof c === 'string') return LISTA_CURSOS.find(lc => lc.value === c)?.label || c;
            return c.label || c.name || JSON.stringify(c);
        }).join(', ');
    }, [aula.cursos]);

    const labObj = aula.laboratorio && labsPorNome ? labsPorNome.get(String(aula.laboratorio).trim().toLowerCase()) : null;
    const labSigla = labObj?.sigla || (aula.laboratorio ? aula.laboratorio.slice(0, 10) : '');
    const labDesativado = labObj && labObj.ativo === false;
    const professorVisivel = !isPublicViewer ? (aula.professor_nome || (aula.isRevisao ? aula.professorRevisao : null)) : null;

    const horarioFormatado = useMemo(() => {
        const start = dayjs(aula.start);
        const end = dayjs(aula.end);
        return `${start.isValid() ? start.format('HH:mm') : '--:--'} - ${end.isValid() ? end.format('HH:mm') : '--:--'}`;
    }, [aula.start, aula.end]);
    const horarioInicial = useMemo(() => {
        const start = dayjs(aula.start);
        return start.isValid() ? start.format('HH:mm') : '--:--';
    }, [aula.start]);

    const handleCardClick = () => {
        if (isSelectionMode) { onToggleSelect(aula.id); return; }
        if (isMobile) setDrawerOpen(true);
        else setExpanded(!expanded);
    };

    const corBorda = aula.status === 'pendente'
        ? '#ff9800'  // laranja para pendentes
        : aula.isProva
            ? '#f44336'  // vermelho para provas
            : aula.isRevisao
                ? '#9c27b0'  // roxo para revisões
                : (CURSO_COLORS[aula.cursos?.[0]] || CURSO_COLORS.default);

    const tipoRevisaoLabel = aula.tipoRevisaoLabel || 'Revisão';

    const agora = dayjs();
    const inicioAula = aula.start ? dayjs(aula.start) : null;
    const fimAula = aula.end ? dayjs(aula.end) : (inicioAula ? inicioAula.add(2, 'hour') : null);
    const emAndamento = Boolean(inicioAula && fimAula && agora.isAfter(inicioAula) && agora.isBefore(fimAula));
    const encerradaHoje = Boolean(inicioAula && fimAula && inicioAula.isSame(agora, 'day') && agora.isAfter(fimAula));

    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
        id: `aula-${aula.id}`,
        data: { aula },
        disabled: !isCoordenador || isSelectionMode,
    });

    return (
        <>
            <Paper
                ref={setNodeRef}
                {...listeners}
                {...attributes}
                elevation={expanded ? 6 : 2}
                sx={{
                    width: '100%', mb: 1, position: 'relative',
                    borderLeft: `4px solid ${corBorda}`,
                    transition: isDragging ? 'none' : 'all 0.2s',
                    transform: transform
                        ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
                        : (isSelected ? 'scale(0.98)' : 'scale(1)'),
                    zIndex: isDragging ? 50 : undefined,
                    opacity: isDragging ? 0.6 : (aula.status === 'pendente' ? 0.82 : encerradaHoje ? 0.72 : 1),
                    boxShadow: emAndamento ? `0 0 0 2px ${theme.palette.success.main}` : undefined,
                    border: aula.status === 'pendente'
                        ? '2px dashed #ed6c02'
                        : isSelected
                            ? '1px solid #1976d2'
                            : aula.isProva
                                ? '3px double #f44336'
                                : aula.isRevisao
                                    ? '2px dotted #9c27b0'
                                    : undefined,
                    bgcolor: isSelected
                        ? (theme.palette.mode === 'dark' ? 'rgba(25, 118, 210, 0.2)' : 'rgba(25, 118, 210, 0.08)')
                        : aula.status === 'pendente'
                            ? (theme.palette.mode === 'dark' ? 'rgba(255, 152, 0, 0.12)' : 'rgba(255, 152, 0, 0.08)')
                            : aula.isProva
                                ? (theme.palette.mode === 'dark' ? 'rgba(244, 67, 54, 0.07)' : 'rgba(244, 67, 54, 0.04)')
                                : aula.isRevisao
                                    ? (theme.palette.mode === 'dark' ? 'rgba(156, 39, 176, 0.07)' : 'rgba(156, 39, 176, 0.04)')
                                    : 'background.paper',
                    color: 'text.primary'
                }}
            >
                {isSelectionMode && (
                    <Box sx={{ position: 'absolute', top: 4, left: 4, zIndex: 2 }}>
                        <Checkbox size="small" checked={isSelected} onChange={() => onToggleSelect(aula.id)} onClick={(e) => e.stopPropagation()} />
                    </Box>
                )}

                {isCoordenador && !isSelectionMode && (
                    <>
                        <IconButton size="small" onClick={handleMenuClick} sx={{ position: 'absolute', top: 4, right: 4, zIndex: 2 }}><MoreVertIcon fontSize="small" /></IconButton>
                        <Menu 
                            anchorEl={anchorEl} 
                            open={openMenu} 
                            onClose={() => setAnchorEl(null)}
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                        >
                            <MenuItem onClick={() => { onEdit(aula); setAnchorEl(null); }}>
                                <ListItemIcon><EditIcon fontSize="small" /></ListItemIcon>
                                <ListItemText primary="Editar" />
                            </MenuItem>
                            <MenuItem onClick={() => { compartilharAulaWhatsApp(aula); setAnchorEl(null); }}>
                                <ListItemIcon><ShareIcon fontSize="small" /></ListItemIcon>
                                <ListItemText primary="Compartilhar no WhatsApp" />
                            </MenuItem>
                            <MenuItem onClick={() => { window.dispatchEvent(new CustomEvent('cronolab-duplicar-aula', { detail: aula })); setAnchorEl(null); }}>
                                <ListItemIcon><EventIcon fontSize="small" color="primary" /></ListItemIcon>
                                <ListItemText primary="Duplicar (+7d / série)" />
                            </MenuItem>
                            <MenuItem onClick={() => { window.dispatchEvent(new CustomEvent('cronolab-reportar-aula', { detail: aula })); setAnchorEl(null); }}>
                                <ListItemIcon><BlockIcon fontSize="small" color="warning" /></ListItemIcon>
                                <ListItemText primary="Algo errado nesta aula?" />
                            </MenuItem>
                            <MenuItem onClick={() => { onDelete(aula); setAnchorEl(null); }} sx={{ color: 'error.main' }}>
                                <ListItemIcon><DeleteIcon fontSize="small" sx={{ color: 'error.main' }} /></ListItemIcon>
                                <ListItemText primary="Excluir" />
                            </MenuItem>
                        </Menu>
                    </>
                )}

                <Tooltip
                    arrow
                    enterDelay={350}
                    disableHoverListener={isMobile || isSelectionMode}
                    title={
                        <Box sx={{ p: 0.75, maxWidth: 280 }}>
                            <Typography variant="subtitle2" fontWeight={700} display="block" gutterBottom>
                                {aula.title || 'Sem Título'}
                            </Typography>
                            <Typography variant="caption" display="block">
                                🧪 {aula.laboratorio} · ⏰ {horarioFormatado}
                            </Typography>
                            <Typography variant="caption" display="block" sx={{ mt: 0.25 }}>
                                🎓 {cursosNomes}
                            </Typography>
                            {!isPublicViewer && (
                                <Typography variant="caption" display="block" sx={{ mt: 0.25, color: aula.preparado ? '#81c784' : '#ffb74d', fontWeight: 700 }}>
                                    {aula.preparado ? '🧪 Bancada preparada' : '⏳ Aguardando preparo'}
                                    {aula.proposto_por_nome ? ` · Por ${aula.proposto_por_nome}` : ''}
                                </Typography>
                            )}
                            {aula.observacoes && (
                                <Typography variant="caption" display="block" sx={{ mt: 0.5, opacity: 0.9 }}>
                                    📝 {aula.observacoes.slice(0, 120)}{aula.observacoes.length > 120 ? '...' : ''}
                                </Typography>
                            )}
                        </Box>
                    }
                >
                <Box onClick={handleCardClick} sx={{ p: 1.5, pl: isSelectionMode ? 5 : 1.5, cursor: 'pointer' }}>
                    {/* Badge de pendente para o coordenador */}
                    {aula.status === 'pendente' && (
                        <Chip
                            label="⏳ Aguardando Aprovação"
                            size="small"
                            sx={{
                                mb: 0.5, height: 18, fontSize: '0.6rem',
                                bgcolor: 'rgba(255,152,0,0.2)', color: '#ed6c02',
                                fontWeight: 'bold'
                            }}
                        />
                    )}
                    {/* Badge de prova */}
                    {aula.status !== 'pendente' && aula.isProva && (
                        <Chip
                            label="📝 Prova"
                            size="small"
                            sx={{
                                mb: 0.5, height: 18, fontSize: '0.6rem',
                                bgcolor: 'rgba(244,67,54,0.15)', color: '#f44336',
                                fontWeight: 'bold'
                            }}
                        />
                    )}
                    {/* Badge de revisão */}
                    {!aula.isProva && aula.isRevisao && (
                        <Chip
                            label={`📖 ${tipoRevisaoLabel}`}
                            size="small"
                            sx={{
                                mb: 0.5, height: 18, fontSize: '0.6rem',
                                bgcolor: 'rgba(156,39,176,0.15)', color: '#9c27b0',
                                fontWeight: 'bold'
                            }}
                        />
                    )}
                    {isMobile ? (
                        <>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5, mb: 0.3, pr: isCoordenador ? 3 : 0 }}>
                                <Typography variant="caption" fontWeight={700} color="text.secondary">
                                    {horarioInicial}{labSigla ? ` · ${labSigla}` : ''}
                                </Typography>
                                <Box sx={{ display: 'flex', gap: 0.4, alignItems: 'center' }}>
                                    {(aula.cursos || []).slice(0, 3).map((c, i) => (
                                        <Box
                                            key={i}
                                            sx={{
                                                width: 8, height: 8, borderRadius: '50%',
                                                bgcolor: CURSO_COLORS[typeof c === 'string' ? c : c?.value] || CURSO_COLORS.default,
                                            }}
                                        />
                                    ))}
                                </Box>
                            </Box>
                            <Typography variant="subtitle2" fontWeight="bold" noWrap sx={{ color: 'text.primary' }}>
                                {aula.title || 'Sem Título'}
                            </Typography>
                        </>
                    ) : (
                        <>
                            <Typography
                                variant="subtitle2"
                                fontWeight="bold"
                                sx={{
                                    color: 'text.primary',
                                    pr: isCoordenador ? 3 : 0,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                }}
                            >
                                {aula.title || 'Sem Título'}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
                                {horarioFormatado}
                            </Typography>
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 0.5, alignItems: 'center' }}>
                                {aula.laboratorio && (
                                    <Chip
                                        label={labDesativado ? `${aula.laboratorio} (Desativado)` : aula.laboratorio}
                                        size="small"
                                        variant="outlined"
                                        color={labDesativado ? 'default' : 'primary'}
                                        sx={{ fontSize: '0.68rem', height: 20 }}
                                    />
                                )}
                                {(aula.cursos || []).slice(0, 2).map((c, i) => {
                                    const val = typeof c === 'string' ? c : (c?.label || c?.name || '');
                                    const label = LISTA_CURSOS.find(lc => lc.value === val)?.label || val;
                                    return (
                                        <Chip
                                            key={i}
                                            label={label}
                                            size="small"
                                            sx={{
                                                fontSize: '0.65rem',
                                                height: 20,
                                                bgcolor: `${CURSO_COLORS[val] || CURSO_COLORS.default}22`,
                                                color: 'text.primary',
                                            }}
                                        />
                                    );
                                })}
                                {(aula.cursos || []).length > 2 && (
                                    <Chip label={`+${aula.cursos.length - 2}`} size="small" sx={{ fontSize: '0.65rem', height: 20 }} />
                                )}
                            </Box>
                            {professorVisivel && (
                                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                                    <strong>Professor:</strong> {professorVisivel}
                                </Typography>
                            )}
                            {aula.observacoes && aula.observacoes.trim() !== '' && (
                                <Tooltip title={aula.observacoes}>
                                    <Typography variant="caption" color="text.secondary" display="block" noWrap>
                                        <strong>Obs.:</strong> {aula.observacoes}
                                    </Typography>
                                </Tooltip>
                            )}
                        </>
                    )}
                    {/* Expand inline — só desktop (sem repetir Lab/Cursos já visíveis nos chips) */}
                    {!isMobile && (
                        <Collapse in={expanded && !isSelectionMode} timeout="auto" unmountOnExit>
                            <Divider sx={{ my: 1 }} />
                            {(aula.cursos || []).length > 2 && (
                                <Typography variant="body2" sx={{ color: 'text.primary' }}><strong>Cursos:</strong> {cursosNomes}</Typography>
                            )}
                            {!isPublicViewer && aula.proposto_por_nome && (
                                <Typography variant="body2" sx={{ color: 'text.secondary' }}><strong>Proposto por:</strong> {aula.proposto_por_nome}</Typography>
                            )}
                            {aula.observacoes && aula.observacoes.trim() !== '' && (
                                <Typography variant="body2" sx={{ color: 'text.primary', mt: 0.5 }}>
                                    <strong>Observações:</strong> {aula.observacoes}
                                </Typography>
                            )}
                        </Collapse>
                    )}
                </Box>
                </Tooltip>
            </Paper>

            {/* Bottom Drawer — mobile */}
            <SwipeableDrawer
                anchor="bottom"
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                onOpen={() => {}}
                disableSwipeToOpen
                PaperProps={{ sx: { borderTopLeftRadius: 16, borderTopRightRadius: 16, pb: 4 } }}
            >
                {/* Alça */}
                <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1.5, pb: 1 }}>
                    <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider' }} />
                </Box>

                {/* Header colorido */}
                <Box sx={{ px: 2, mb: 2 }}>
                    <Box sx={{ p: 1.5, borderRadius: 2, borderLeft: `5px solid ${corBorda}`, bgcolor: `${corBorda}18` }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <Box sx={{ flex: 1, pr: 1 }}>
                                {aula.isRevisao && (
                                    <Chip
                                        label={`📖 ${tipoRevisaoLabel}`}
                                        size="small"
                                        sx={{ mb: 0.5, bgcolor: 'rgba(156,39,176,0.15)', color: '#9c27b0', fontWeight: 'bold', fontSize: '0.65rem' }}
                                    />
                                )}
                                <Typography variant="h6" fontWeight="bold">
                                    {aula.title || 'Sem Título'}
                                </Typography>
                            </Box>
                            <IconButton size="small" onClick={() => setDrawerOpen(false)}>
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </Box>
                    </Box>
                </Box>

                <Box sx={{ px: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <ScheduleIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                        <Box>
                            <Typography variant="caption" color="text.secondary">Horário</Typography>
                            <Typography variant="body2" fontWeight="medium">{horarioFormatado}</Typography>
                        </Box>
                    </Box>
                    {professorVisivel && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <SchoolIcon fontSize="small" sx={{ color: '#9c27b0' }} />
                            <Box>
                                <Typography variant="caption" color="text.secondary">Professor responsável</Typography>
                                <Typography variant="body2" fontWeight="medium">{professorVisivel}</Typography>
                            </Box>
                        </Box>
                    )}
                    {aula.laboratorio && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography sx={{ fontSize: 18 }}>🏛️</Typography>
                            <Box>
                                <Typography variant="caption" color="text.secondary">Laboratório</Typography>
                                <Typography variant="body2" fontWeight="medium">{aula.laboratorio}</Typography>
                            </Box>
                        </Box>
                    )}
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                        <SchoolIcon fontSize="small" sx={{ color: 'text.secondary', mt: 0.3 }} />
                        <Box>
                            <Typography variant="caption" color="text.secondary">Cursos</Typography>
                            <Typography variant="body2" fontWeight="medium">{cursosNomes}</Typography>
                        </Box>
                    </Box>

                    {aula.observacoes && aula.observacoes.trim() !== '' && (
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                            <Typography sx={{ fontSize: 18 }}>📝</Typography>
                            <Box>
                                <Typography variant="caption" color="text.secondary">Observações</Typography>
                                <Typography variant="body2" fontWeight="medium">{aula.observacoes}</Typography>
                            </Box>
                        </Box>
                    )}

                    <Button
                        fullWidth
                        variant="outlined"
                        startIcon={<ShareIcon />}
                        onClick={() => compartilharAulaWhatsApp(aula)}
                    >
                        Compartilhar no WhatsApp
                    </Button>
                    <Button
                        fullWidth
                        size="small"
                        color="warning"
                        onClick={() => {
                            setDrawerOpen(false);
                            window.dispatchEvent(new CustomEvent('cronolab-reportar-aula', { detail: aula }));
                        }}
                    >
                        Algo errado nesta aula?
                    </Button>

                    {isCoordenador && (
                        <>
                            <Divider />
                            <Box sx={{ display: 'flex', gap: 1 }}>
                                <Button fullWidth variant="outlined" startIcon={<EditIcon />}
                                    onClick={() => { setDrawerOpen(false); onEdit(aula); }}>
                                    Editar
                                </Button>
                                <Button fullWidth variant="outlined" color="error" startIcon={<DeleteIcon />}
                                    onClick={() => { setDrawerOpen(false); onDelete(aula); }}>
                                    Excluir
                                </Button>
                            </Box>
                        </>
                    )}
                </Box>
            </SwipeableDrawer>
        </>
    );
};

// ─── DayColumn: coluna de um dia no calendário semanal ────────────────────────
const DayColumn = ({ day, viewMode, aulasDay: aulasDayProp, eventosDay: eventosDayProp, aulasFiltradas, eventosFiltrados, periodosBloqueio,
    filtroAtivo, userInfo, theme, handleDayClick,
    setEventoParaAcao, setIsEventModalOpen, fetchDados,
    setAulaParaAcao, setIsEditModalOpen, setIsDeleteModalOpen, setIsAddModalOpen,
    handleExcluirAulaComDesfazer, handleExcluirEventoComDesfazer,
    isSelectionMode, selectedAulasIds, setSelectedAulasIds, selectedEventosIds, setSelectedEventosIds }) => {

    const isToday = day.isSame(dayjs(), 'day');
    const periodoInativo = periodosBloqueio.find(p => day.isBetween(p.start, p.end, 'day', '[]'));
    const isBlocked = !!periodoInativo;
    const isDayMode = viewMode === 'day';
    const LIMITE = 4;

    const aulasDay   = aulasDayProp ?? aulasFiltradas.filter(a => dayjs(a.start).isSame(day, 'day'));
    const eventosDay = eventosDayProp ?? eventosFiltrados.filter(e => dayjs(e.start).isSame(day, 'day'));
    const totalItens = aulasDay.length + eventosDay.length;

    const compactar = !isDayMode && !filtroAtivo;
    const [expandidoColuna, setExpandidoColuna] = useState(false);
    const mostrarTudo = !compactar || expandidoColuna;
    const aulasVisiveis   = mostrarTudo ? aulasDay   : aulasDay.slice(0, LIMITE);
    const eventosVisiveis = mostrarTudo ? eventosDay : eventosDay.slice(0, LIMITE);
    const ocultos = Math.max(0, totalItens - LIMITE);

    const { setNodeRef: setDropRef, isOver } = useDroppable({
        id: `day-${day.format('YYYY-MM-DD')}`,
        data: { day },
    });

    return (
        <Grid size={{ xs: 12, md: isDayMode ? 12 : 1.71 }}>
            <Paper
                ref={setDropRef}
                elevation={isToday ? 4 : 1}
                sx={{
                    p: 1,
                    minHeight: isDayMode ? 'auto' : '70vh',
                    outline: isOver ? '2px dashed #1E7EC8' : undefined,
                    bgcolor: isBlocked 
                        ? (theme.palette.mode === 'dark' ? 'rgba(211, 47, 47, 0.1)' : 'rgba(244, 67, 54, 0.05)') 
                        : (isToday ? (theme.palette.mode === 'dark' ? 'rgba(25, 118, 210, 0.1)' : 'rgba(25, 118, 210, 0.04)') : 'background.paper'),
                    borderTop: isToday ? '4px solid' : 'none',
                    borderTopColor: isToday ? 'primary.main' : 'transparent',
                    borderRadius: 2,
                    position: 'relative'
                }}
            >
                <Tooltip title={viewMode === 'week' ? "Clique para ampliar este dia" : ""}>
                    <Box 
                        role={viewMode === 'week' ? 'button' : undefined}
                        tabIndex={viewMode === 'week' ? 0 : undefined}
                        onClick={() => handleDayClick(day)}
                        onKeyDown={(e) => {
                            if (viewMode === 'week' && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                handleDayClick(day);
                            }
                        }}
                        sx={{ 
                            cursor: viewMode === 'week' ? 'pointer' : 'default',
                            p: 1, mb: 1, borderRadius: 1,
                            transition: 'background-color 0.2s',
                            '&:hover': viewMode === 'week' ? { bgcolor: 'action.hover' } : {}
                        }}
                    >
                        <Typography
                            variant={isDayMode ? "h6" : "subtitle2"} align="center"
                            sx={{ fontWeight: 'bold', color: isToday ? 'primary.main' : 'text.secondary', textTransform: 'capitalize' }}>
                            {day.format(isDayMode ? 'dddd, DD [de] MMMM' : 'ddd, DD/MM')}
                        </Typography>
                        {!isDayMode && (
                            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 0.75, mt: 0.35 }}>
                                {totalItens > 0 && (
                                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.75rem' }}>
                                        {totalItens} aula{totalItens !== 1 ? 's' : ''}
                                    </Typography>
                                )}
                                <Chip
                                    size="small"
                                    label="Raio-X"
                                    variant="outlined"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        window.dispatchEvent(new CustomEvent('cronolab-raio-x-dia', { detail: day }));
                                    }}
                                    sx={{ height: 18, fontSize: '0.65rem', cursor: 'pointer' }}
                                />
                            </Box>
                        )}
                        {isBlocked && (
                            <Box sx={{ textAlign: 'center', mt: 0.5 }}>
                                <Chip 
                                    label={`🚫 ${periodoInativo.descricao}`} 
                                    size="small" 
                                    color="error" 
                                    sx={{ 
                                        height: 'auto', 
                                        py: 0.5, 
                                        fontSize: '0.68rem', 
                                        fontWeight: 'bold', 
                                        whiteSpace: 'normal',
                                        '& .MuiChip-label': { px: 1, whiteSpace: 'normal' } 
                                    }} 
                                />
                            </Box>
                        )}
                    </Box>
                </Tooltip>
                <Divider sx={{ mb: 1.5 }} />
                
                {isBlocked ? (
                    <Box sx={{ p: 1.5, textAlign: 'center', bgcolor: 'rgba(244, 67, 54, 0.08)', borderRadius: 1.5, border: '1px dashed rgba(244, 67, 54, 0.4)', my: 1 }}>
                        <Typography variant="body2" color="error.main" fontWeight="bold">
                            🚫 Sem Expediente
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                            Atividades suspensas / Feriado nesta data.
                        </Typography>
                        {totalItens > 0 && (
                            <Typography variant="caption" color="error.dark" sx={{ display: 'block', mt: 1, fontWeight: 700, bgcolor: 'rgba(244, 67, 54, 0.12)', p: 0.5, borderRadius: 1 }}>
                                ⚠️ {totalItens} agendamento(s) suspenso(s)
                            </Typography>
                        )}
                    </Box>
                ) : (
                    <>
                        <Box sx={isDayMode
                            ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 2 }
                            : { display: 'flex', flexDirection: 'column', gap: 1 }
                        }>
                            {eventosVisiveis.map(evento => (
                                <EventoCard 
                                    key={evento.id} evento={evento}
                                    isCoordenador={userInfo?.role === 'coordenador'}
                                    onEdit={() => { setEventoParaAcao(evento); setIsEventModalOpen(true); }}
                                    onDelete={() => handleExcluirEventoComDesfazer(evento)}
                                    isSelectionMode={isSelectionMode}
                                    isSelected={selectedEventosIds.includes(evento.id)}
                                    onToggleSelect={(id) => setSelectedEventosIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id])}
                                />
                            ))}
                            {aulasVisiveis.map(aula => (
                                <AulaCard 
                                    key={aula.id} aula={aula}
                                    isCoordenador={userInfo?.role === 'coordenador'}
                                    isPublicViewer={!userInfo || userInfo?.role === 'visualizador'}
                                    onEdit={(a) => { setAulaParaAcao(a); setIsEditModalOpen(true); }}
                                    onDelete={handleExcluirAulaComDesfazer}
                                    isSelectionMode={isSelectionMode} 
                                    isSelected={selectedAulasIds.includes(aula.id)}
                                    onToggleSelect={(id) => setSelectedAulasIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id])}
                                />
                            ))}
                        </Box>

                        {compactar && ocultos > 0 && (
                            <Box
                                onClick={() => setExpandidoColuna(v => !v)}
                                sx={{
                                    mt: 1, py: 0.8, px: 1,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5,
                                    cursor: 'pointer', borderRadius: 1,
                                    bgcolor: 'action.hover',
                                    '&:hover': { bgcolor: 'action.selected' },
                                    transition: 'background-color 0.15s',
                                }}
                            >
                                <ExpandMoreIcon sx={{ fontSize: 14, color: 'text.secondary', transform: expandidoColuna ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                <Typography variant="caption" color="text.secondary">
                                    {expandidoColuna ? 'Ver menos' : `+${ocultos} mais`}
                                </Typography>
                            </Box>
                        )}
                    </>
                )}
                
                {userInfo?.role === 'coordenador' && !isBlocked && !isSelectionMode && (
                    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2, opacity: 0.3, '&:hover': { opacity: 1 } }}>
                        <IconButton size="small" onClick={() => { setAulaParaAcao({ dataInicio: day }); setIsAddModalOpen(true); }}>
                            <AddIcon fontSize="small" />
                        </IconButton>
                    </Box>
                )}
            </Paper>
        </Grid>
    );
};

function CalendarioCronograma({ userInfo }) {
    const { ativos: labsAtivos } = useLaboratorios();
    const theme = useTheme();
    const [searchParams, setSearchParams] = useSearchParams();
    const queryClient = useQueryClient();

    const FILTROS_PADRAO = { laboratorio: [], cursos: [], assunto: '', turno: [], status: ['aprovada'], tipoConteudo: 'todos' };
    const lerFiltrosSalvos = () => {
        try {
            const raw = localStorage.getItem(STORAGE_KEY_FILTROS);
            if (!raw) return null;
            return { ...FILTROS_PADRAO, ...JSON.parse(raw) };
        } catch {
            return null;
        }
    };

    const atualizarUrl = useCallback((mudancas) => {
        setSearchParams((prev) => {
            const p = new URLSearchParams(prev);
            Object.entries(mudancas).forEach(([k, v]) => (v == null || v === '' ? p.delete(k) : p.set(k, v)));
            return p;
        }, { replace: true });
    }, [setSearchParams]);
    
    // --- ESTADO DE VISUALIZAÇÃO ('week' ou 'day') ---
    const [viewMode, setViewMode] = useState('week'); 

    const [currentDate, setCurrentDate] = useState(() => {
        const dateParam = searchParams.get('date');
        return dateParam ? dayjs(dateParam) : dayjs();
    });

    const [isPickerOpen, setIsPickerOpen] = useState(false);
    const [aulas, setAulas] = useState([]);
    const [eventos, setEventos] = useState([]);
    const [aulasFiltradas, setAulasFiltradas] = useState([]);
    const [eventosFiltrados, setEventosFiltrados] = useState([]);
    const [loading, setLoading] = useState(true);
    const [periodosBloqueio, setPeriodosBloqueio] = useState([]); 
    
    const [filtros, setFiltros] = useState(() => {
        const cursoParam = searchParams.get('curso');
        const turnoParam = searchParams.get('turno');
        const labParam = searchParams.get('lab');
        if (cursoParam || turnoParam || labParam) {
            return {
                ...FILTROS_PADRAO,
                cursos: cursoParam ? [cursoParam] : [],
                turno: turnoParam ? [turnoParam] : [],
                laboratorio: labParam ? [labParam] : [],
            };
        }
        const saved = lerFiltrosSalvos();
        if (saved) return saved;
        const turmaSaved = localStorage.getItem('cronolab_minha_turma');
        if (turmaSaved) {
            try {
                const t = JSON.parse(turmaSaved);
                return { ...FILTROS_PADRAO, cursos: t.curso ? [t.curso] : [], turno: t.turno ? [t.turno] : [] };
            } catch { /* ignore */ }
        }
        return FILTROS_PADRAO;
    });

    const [aulaAlvoId, setAulaAlvoId] = useState(null);
    const [aulaDetalheDireto, setAulaDetalheDireto] = useState(null);
    const [dadosOfflineEm, setDadosOfflineEm] = useState(null);
    const [aulaReportar, setAulaReportar] = useState(null);
    const [reporteComentario, setReporteComentario] = useState('');
    const [enviandoReporte, setEnviandoReporte] = useState(false);
    const [aulaDuplicar, setAulaDuplicar] = useState(null);
    const [semanasDuplicar, setSemanasDuplicar] = useState(1);
    const [duplicando, setDuplicando] = useState(false);
    const [quickBookData, setQuickBookData] = useState(null);
    const [raioXDia, setRaioXDia] = useState(null);

    const dndSensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
    );

    const handleDragEnd = async (event) => {
        if (userInfo?.role !== 'coordenador' || isSelectionMode) return;
        const aula = event.active?.data?.current?.aula;
        const targetDay = event.over?.data?.current?.day;
        if (!aula || !targetDay || dayjs(aula.start).isSame(targetDay, 'day')) return;

        const periodoBloq = periodosBloqueio.find((p) => targetDay.isBetween(p.start, p.end, 'day', '[]'));
        if (periodoBloq) {
            toast.warning(`Dia bloqueado: ${periodoBloq.descricao}`);
            return;
        }

        const iniOrig = dayjs(aula.start);
        const fimOrig = dayjs(aula.end || iniOrig.add(2, 'hour'));
        const novaIni = targetDay.hour(iniOrig.hour()).minute(iniOrig.minute()).second(0).toISOString();
        const novaFim = targetDay.hour(fimOrig.hour()).minute(fimOrig.minute()).second(0).toISOString();

        const conflitoLocal = aulas.some(
            (x) =>
                x.id !== aula.id &&
                x.laboratorio === aula.laboratorio &&
                x.horario_slot === aula.horario_slot &&
                dayjs(x.start).isSame(targetDay, 'day')
        );
        if (conflitoLocal) {
            toast.error(`Conflito: ${aula.laboratorio} já possui aula em ${targetDay.format('DD/MM')} (${aula.horario_slot}).`);
            return;
        }

        const { error } = await supabase
            .from('aulas')
            .update({ data_inicio: novaIni, data_fim: novaFim, updated_at: new Date().toISOString() })
            .eq('id', aula.id);

        if (error) {
            toast.error('Não foi possível mover a aula (verifique conflitos).');
            return;
        }
        toast.success(`Aula "${aula.title}" movida para ${targetDay.format('DD/MM')}!`);
        fetchDados();
    };

    useEffect(() => {
        const handler = (e) => {
            if (e.detail) {
                setAulaReportar(e.detail);
                setReporteComentario('');
            }
        };
        const dupHandler = (e) => {
            if (e.detail) {
                setAulaDuplicar(e.detail);
                setSemanasDuplicar(1);
            }
        };
        const raioXHandler = (e) => {
            if (e.detail) setRaioXDia(e.detail);
        };
        window.addEventListener('cronolab-reportar-aula', handler);
        window.addEventListener('cronolab-duplicar-aula', dupHandler);
        window.addEventListener('cronolab-raio-x-dia', raioXHandler);
        return () => {
            window.removeEventListener('cronolab-reportar-aula', handler);
            window.removeEventListener('cronolab-duplicar-aula', dupHandler);
            window.removeEventListener('cronolab-raio-x-dia', raioXHandler);
        };
    }, []);

    const [minhaTurmaOpen, setMinhaTurmaOpen] = useState(false);
    const [turmaCursoSel, setTurmaCursoSel] = useState('');
    const [turmaTurnoSel, setTurmaTurnoSel] = useState('');
    const [legendaAberta, setLegendaAberta] = useState(false);
    const [visoesSalvas, setVisoesSalvas] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem('cronolab_visoes_salvas') || '[]');
        } catch {
            return [];
        }
    });
    const [salvarVisaoOpen, setSalvarVisaoOpen] = useState(false);
    const [nomeNovaVisao, setNomeNovaVisao] = useState('');
    
    const [filtrosVisiveis, setFiltrosVisiveis] = useState(() => {
        const parsed = lerFiltrosSalvos();
        if (!parsed) return false;
        return (parsed.laboratorio?.length || 0) > 0 || (parsed.cursos?.length || 0) > 0 || (parsed.turno?.length || 0) > 0 || Boolean(parsed.assunto);
    });
    
    // Modais
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isEventModalOpen, setIsEventModalOpen] = useState(false);
    const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
    const [isBulkEditModalOpen, setIsBulkEditModalOpen] = useState(false);
    const [bulkEditTarget, setBulkEditTarget] = useState('aula'); // 'aula' | 'evento'
    const [bulkEditFields, setBulkEditFields] = useState({
        assunto: '', observacoes: '', cursos: [],
        dataInicio: null, laboratorio: '', horario: '',
        tipoAula: '', // 'aula' | 'revisao' | 'prova' | '' (não alterar)
        tipoEvento: '' // 'Manutenção' | 'Feriado' | 'Evento' | 'Giro' | 'Outro' | '' (não alterar)
    });
    const [bulkEditLoading, setBulkEditLoading] = useState(false);
    const [bulkEditConflitos, setBulkEditConflitos] = useState([]); // lista de conflitos encontrados
    
    const [aulaParaAcao, setAulaParaAcao] = useState(null);
    const [eventoParaAcao, setEventoParaAcao] = useState(null);
    const [actionLoading, setActionLoading] = useState(false);
    const [feedback, setFeedback] = useState({ open: false, message: '', severity: 'info' });

    // Seleção
    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [selectedAulasIds, setSelectedAulasIds] = useState([]);
    const [selectedEventosIds, setSelectedEventosIds] = useState([]);

    // --- CÁLCULOS DE DATA ---
    const weekStart = useMemo(() => currentDate.startOf('week'), [currentDate]);
    const weekEnd = useMemo(() => currentDate.endOf('week'), [currentDate]);
    const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => weekStart.add(i, 'day')), [weekStart]);

    // Define quais dias mostrar com base no modo
    const daysToShow = useMemo(() => {
        if (viewMode === 'day') return [currentDate]; // Mostra só o dia selecionado (expandido)
        return weekDays; // Mostra os 7 dias
    }, [viewMode, currentDate, weekDays]);

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY_FILTROS, JSON.stringify(filtros));
    }, [filtros]);

    const limparFiltros = () => {
        setFiltros({ laboratorio: [], cursos: [], assunto: '', turno: [], status: ['aprovada'], tipoConteudo: 'todos' });
    };

    const fetchDados = useCallback(async () => {
        setLoading(true);
        const startISO = weekStart.toISOString();
        const endISO = weekEnd.toISOString();
        const isPublic = !userInfo || userInfo?.role === 'visualizador';
        const key = [isPublic ? 'aulas-publicas' : 'aulas-equipe', startISO, userInfo?.role || 'anon'];

        const buscar = async () => {
            const selectAulas = isPublic
                ? 'id, assunto, tipo_atividade, laboratorio, laboratorio_id, horario_slot, data_inicio, data_fim, status, is_revisao, tipo_revisao, tipo_revisao_label, is_prova, liga, observacoes, origem, created_at, updated_at, aula_cursos(curso)'
                : '*, aula_cursos(curso)';
            const [aulasRes, eventosRes, periodosRes] = await Promise.all([
                supabase.from('aulas')
                    .select(selectAulas)
                    .gte('data_inicio', startISO)
                    .lte('data_inicio', endISO)
                    .order('data_inicio', { ascending: true }),
                supabase.from('eventos_manutencao')
                    .select('*')
                    .gte('data_inicio', startISO)
                    .lte('data_inicio', endISO),
                supabase.from('periodos_sem_atividade')
                    .select('*')
                    .lte('data_inicio', endISO)
                    .gte('data_fim', startISO)
            ]);
            if (aulasRes.error) throw aulasRes.error;
            if (eventosRes.error) throw eventosRes.error;
            if (periodosRes.error) throw periodosRes.error;
            return {
                aulas: aulasRes.data || [],
                eventos: eventosRes.data || [],
                periodos: periodosRes.data || [],
            };
        };

        try {
            let bundle;
            let usouCacheOffline = false;
            try {
                bundle = await queryClient.fetchQuery({ queryKey: key, queryFn: buscar, staleTime: 30_000 });
            } catch (err) {
                bundle = queryClient.getQueryData(key);
                if (!bundle) throw err;
                usouCacheOffline = true;
            }

            if (usouCacheOffline) {
                const updatedAt = queryClient.getQueryState(key)?.dataUpdatedAt;
                setDadosOfflineEm(updatedAt ? dayjs(updatedAt).format('HH:mm') : 'cache');
            } else {
                setDadosOfflineEm(null);
            }

            const aulasData = bundle.aulas || [];
            setAulas(aulasData
                .map(d => ({
                    id: d.id,
                    ...d,
                    title: d.assunto || 'Sem Título',
                    laboratorio: d.laboratorio,
                    cursos: d.aula_cursos?.map(c => c.curso) || [],
                    start: new Date(d.data_inicio),
                    end: new Date(d.data_fim),
                    isRevisao: d.is_revisao || d.tipo_atividade === 'revisao',
                    isProva: d.is_prova || d.tipo_atividade === 'prova'
                }))
                .filter(aula => {
                    if (!aula.status || aula.status === 'aprovada') return true;
                    if (aula.status === 'pendente') return userInfo?.role === 'coordenador';
                    return false;
                })
            );

            const eventosData = bundle.eventos || [];
            setEventos(eventosData.map(d => ({
                id: d.id,
                ...d,
                start: new Date(d.data_inicio),
                end: new Date(d.data_fim)
            })));

            const periodosData = (bundle.periodos || []).map(p => ({
                id: p.id,
                descricao: p.descricao,
                start: dayjs(p.data_inicio).startOf('day'),
                end: dayjs(p.data_fim).endOf('day'),
                tipo: p.tipo
            }));
            setPeriodosBloqueio(periodosData);
        } catch (err) {
            console.warn('Aviso ao carregar dados do calendário:', err.message);
        } finally {
            setLoading(false);
        }
    }, [weekStart, weekEnd, userInfo?.role, queryClient]);

    useEffect(() => { fetchDados(); }, [fetchDados]);

    const aulaParam = searchParams.get('aula');
    useEffect(() => {
        if (!aulaParam) return;
        let ativo = true;
        supabase.from('aulas').select('id, data_inicio').eq('id', aulaParam).maybeSingle()
            .then(({ data }) => {
                if (!ativo) return;
                if (data) {
                    const dt = dayjs(data.data_inicio);
                    setCurrentDate(dt);
                    setViewMode('day');
                    setAulaAlvoId(data.id);
                    atualizarUrl({ date: dt.format('YYYY-MM-DD'), aula: null });
                } else {
                    toast.info('Esta aula foi alterada ou removida.');
                    atualizarUrl({ aula: null });
                }
            });
        return () => { ativo = false; };
    }, [aulaParam, atualizarUrl]);

    useEffect(() => {
        if (!aulaAlvoId) return;
        const alvo = aulas.find((a) => String(a.id) === String(aulaAlvoId));
        if (alvo) {
            setAulaDetalheDireto(alvo);
            setAulaAlvoId(null);
        }
    }, [aulas, aulaAlvoId]);

    const navigate = useNavigate();
    const [perspectiva, setPerspectiva] = useState('todos');
    const [abaCalendario, setAbaCalendario] = useState('semana');

    useEffect(() => {
        const filtrar = (item, isEvento = false) => {
            const matchLab = filtros.laboratorio.length === 0 || filtros.laboratorio.includes(isEvento ? item.laboratorio : item.laboratorio);
            const matchCurso = isEvento ? true : (filtros.cursos.length === 0 || item.cursos?.some(c => filtros.cursos.includes(c)));
            const matchAssunto = !filtros.assunto || (isEvento ? (item.titulo || '') : (item.title || '')).toLowerCase().includes(filtros.assunto.toLowerCase());
            let matchTurno = true;
            if (filtros.turno.length > 0) {
                const hora = dayjs(item.start).hour();
                const turnoItem = hora < 12 ? 'Manhã' : hora < 18 ? 'Tarde' : 'Noite';
                matchTurno = filtros.turno.includes(turnoItem);
            }
            // Filtro de tipo: aulas normais, revisões, provas e eventos/manutenção
            let matchTipo = true;
            if (filtros.tipoConteudo && filtros.tipoConteudo !== 'todos') {
                if (filtros.tipoConteudo === 'evento')   matchTipo = isEvento;
                else if (isEvento)                        matchTipo = false; // Se não escolheu 'evento' nem 'todos', esconde eventos
                else if (filtros.tipoConteudo === 'revisao')  matchTipo = !!item.isRevisao && !item.isProva;
                else if (filtros.tipoConteudo === 'prova')    matchTipo = !!item.isProva;
                else if (filtros.tipoConteudo === 'aula')     matchTipo = !item.isRevisao && !item.isProva;
                else if (filtros.tipoConteudo === 'pendente') matchTipo = item.status === 'pendente';
            }

            // Filtro de Perspectiva
            let matchPerspectiva = true;
            if (perspectiva === 'ocupados') {
                matchPerspectiva = true;
            }

            return matchLab && matchCurso && matchAssunto && matchTurno && matchTipo && matchPerspectiva;
        };

        if (perspectiva === 'livres' && abaCalendario === 'semana') {
            setAbaCalendario('grade');
        }

        setAulasFiltradas(aulas.filter(a => filtrar(a)));
        setEventosFiltrados(eventos.filter(e => filtrar(e, true)));
    }, [aulas, eventos, filtros, perspectiva, abaCalendario]);

    // Navegação
    const handlePrev = () => {
        const unit = viewMode === 'day' ? 'day' : 'week';
        const newDate = currentDate.subtract(1, unit);
        setCurrentDate(newDate);
        atualizarUrl({ date: newDate.format('YYYY-MM-DD') });
    };

    const handleNext = () => {
        const unit = viewMode === 'day' ? 'day' : 'week';
        const newDate = currentDate.add(1, unit);
        setCurrentDate(newDate);
        atualizarUrl({ date: newDate.format('YYYY-MM-DD') });
    };

    const handleToday = () => {
        const today = dayjs();
        setCurrentDate(today);
        atualizarUrl({ date: today.format('YYYY-MM-DD') });
    };

    const handleDayClick = (day) => {
        setCurrentDate(day);
        setViewMode('day');
    };

    const handleBackToWeek = () => {
        setViewMode('week');
    };

    const handleExcluirAulaComDesfazer = async (aula) => {
        if (!aula?.id) return;
        try {
            await registrarLogExclusao(aula, userInfo);
            const { error: delError } = await supabase.from('aulas').delete().eq('id', aula.id);
            if (delError) {
                toast.error('Não foi possível excluir a aula.');
                return;
            }
            fetchDados();

            toast(aula?.isRevisao ? 'Revisão excluída' : 'Aula excluída', {
                duration: 8000,
                action: {
                    label: 'Desfazer',
                    onClick: async () => {
                        const { error: rpcErr } = await supabase.rpc('restaurar_aula_da_lixeira', {
                            p_aula_id: aula.id,
                        });
                        if (rpcErr) {
                            toast.error(rpcErr.message || 'Não foi possível restaurar a aula.');
                            return;
                        }
                        toast.success('Aula restaurada');
                        fetchDados();
                    },
                },
            });
        } catch (err) {
            console.error('Erro ao excluir aula:', err);
            toast.error('Erro ao excluir aula.');
        }
    };

    const handleExcluirEventoComDesfazer = async (evento) => {
        if (!evento?.id) return;
        try {
            const { data: rawEvento } = await supabase
                .from('eventos_manutencao')
                .select('*')
                .eq('id', evento.id)
                .maybeSingle();

            const { error: delErr } = await supabase.from('eventos_manutencao').delete().eq('id', evento.id);
            if (delErr) {
                toast.error('Não foi possível excluir o evento.');
                return;
            }
            fetchDados();

            toast('Evento excluído', {
                duration: 8000,
                action: rawEvento
                    ? {
                        label: 'Desfazer',
                        onClick: async () => {
                            const { error: insErr } = await supabase.from('eventos_manutencao').insert(rawEvento);
                            if (insErr) {
                                toast.error('Não foi possível restaurar o evento.');
                                return;
                            }
                            toast.success('Evento restaurado');
                            fetchDados();
                        },
                    }
                    : undefined,
            });
        } catch (err) {
            console.error('Erro ao excluir evento:', err);
            toast.error('Erro ao excluir evento.');
        }
    };

    const [atalhosOpen, setAtalhosOpen] = useState(false);
    const buscaAssuntoRef = React.useRef(null);

    useAtalhos({
        t: handleToday,
        arrowleft: handlePrev,
        arrowright: handleNext,
        d: () => setViewMode('day'),
        s: () => setViewMode('week'),
        n: () => { if (!isPublicViewer) setIsAddModalOpen(true); },
        '?': () => setAtalhosOpen((v) => !v),
        '/': () => {
            setFiltrosVisiveis(true);
            setTimeout(() => buscaAssuntoRef.current?.focus(), 120);
        },
    });

    const handleBulkDelete = async () => {
        setActionLoading(true);
        try {
            const aulasIdsCopy = [...selectedAulasIds];
            const eventosIdsCopy = [...selectedEventosIds];

            const { data: rawEventos } = eventosIdsCopy.length > 0
                ? await supabase.from('eventos_manutencao').select('*').in('id', eventosIdsCopy)
                : { data: [] };

            const aulasParaLog = aulas.filter(a => aulasIdsCopy.includes(a.id));
            for (const aula of aulasParaLog) {
                await registrarLogExclusao(aula, userInfo);
            }

            if (aulasIdsCopy.length > 0) {
                await supabase.from('aulas').delete().in('id', aulasIdsCopy);
            }
            if (eventosIdsCopy.length > 0) {
                await supabase.from('eventos_manutencao').delete().in('id', eventosIdsCopy);
            }

            const total = aulasIdsCopy.length + eventosIdsCopy.length;
            setIsSelectionMode(false);
            setSelectedAulasIds([]);
            setSelectedEventosIds([]);
            fetchDados();

            toast(`${total} item(ns) excluído(s)`, {
                duration: 10000,
                action: {
                    label: 'Desfazer',
                    onClick: async () => {
                        try {
                            if (aulasIdsCopy.length > 0) {
                                const { error: rpcErr } = await supabase.rpc('restaurar_aulas_da_lixeira', {
                                    p_ids: aulasIdsCopy,
                                });
                                if (rpcErr) throw rpcErr;
                            }
                            if (rawEventos?.length > 0) {
                                const { error: insEvErr } = await supabase.from('eventos_manutencao').insert(rawEventos);
                                if (insEvErr) throw insEvErr;
                            }
                            toast.success(`${total} item(ns) restaurado(s)`);
                            fetchDados();
                        } catch (err) {
                            console.error('Erro ao restaurar lote:', err);
                            toast.error(err?.message || 'Não foi possível restaurar todos os itens.');
                        }
                    },
                },
            });
        } catch (e) {
            console.error("Erro ao excluir em lote:", e);
            setFeedback({ open: true, message: 'Erro ao excluir itens em lote.', severity: 'error' });
        } finally {
            setActionLoading(false);
            setIsBulkDeleteModalOpen(false);
        }
    };

    const handleBulkEdit = async () => {
        setBulkEditLoading(true);
        setBulkEditConflitos([]);
        try {
            const updates = {};
            if (bulkEditFields.assunto.trim())     updates.assunto = bulkEditFields.assunto.trim();
            if (bulkEditFields.observacoes.trim()) updates.observacoes = bulkEditFields.observacoes.trim();
            if (bulkEditFields.tipoAula && bulkEditTarget === 'aula') {
                updates.tipo_atividade = bulkEditFields.tipoAula;
                updates.is_revisao     = bulkEditFields.tipoAula === 'revisao';
            }

            const mudandoData        = !!bulkEditFields.dataInicio;
            const mudandoLab         = !!bulkEditFields.laboratorio;
            const mudandoHorario     = !!bulkEditFields.horario;
            const mudandoAgendamento = mudandoData || mudandoLab || mudandoHorario;

            if (Object.keys(updates).length === 0 && !mudandoAgendamento && (bulkEditTarget !== 'aula' || !bulkEditFields.cursos?.length)) {
                setFeedback({ open: true, message: 'Preencha pelo menos um campo para editar.', severity: 'warning' });
                setBulkEditLoading(false);
                return;
            }

            if (mudandoData && bulkEditFields.dataInicio) {
                const dataNovaObj = dayjs(bulkEditFields.dataInicio).startOf('day');
                const periodoConflito = periodosBloqueio.find(p => {
                    const pStart = dayjs(p.start).startOf('day');
                    const pEnd = dayjs(p.end).endOf('day');
                    return dataNovaObj.isBetween(pStart, pEnd, 'day', '[]');
                });
                if (periodoConflito) {
                    setBulkEditConflitos([{
                        aulaEditada: 'Tentativa de alteração de data',
                        laboratorio: 'Todos',
                        data: dataNovaObj.format('DD/MM/YYYY'),
                        horario: 'Todos',
                        aulaConflito: `🚫 Período Inativo / Feriado: ${periodoConflito.descricao}`
                    }]);
                    setBulkEditLoading(false);
                    return;
                }
            }

            if (bulkEditTarget === 'aula' && selectedAulasIds.length > 0) {
                const { data: aulasAtuais } = await supabase
                    .from('aulas')
                    .select('*')
                    .in('id', selectedAulasIds);

                for (const aula of (aulasAtuais || [])) {
                    const novaData = bulkEditFields.dataInicio
                        ? dayjs(bulkEditFields.dataInicio).startOf('day')
                        : dayjs(aula.data_inicio).startOf('day');
                    const novoLab  = bulkEditFields.laboratorio || aula.laboratorio;
                    const novoSlot = bulkEditFields.horario     || aula.horario_slot;

                    const [hInicio, hFim] = (novoSlot || '07:00-09:10').split('-');
                    const [hI, mI] = (hInicio || '07:00').split(':').map(Number);
                    const [hF, mF] = (hFim || '09:10').split(':').map(Number);

                    const aulaUpdates = {
                        ...updates,
                        laboratorio: novoLab,
                        horario_slot: novoSlot,
                        data_inicio: novaData.hour(hI).minute(mI).second(0).toISOString(),
                        data_fim: novaData.hour(hF).minute(mF).second(0).toISOString(),
                        updated_at: new Date().toISOString()
                    };

                    const { error: updErr } = await supabase.from('aulas').update(aulaUpdates).eq('id', aula.id);
                    if (updErr) throw updErr;

                    await registrarLogEdicao(aula, userInfo, 'aulas');

                    if (bulkEditFields.cursos && bulkEditFields.cursos.length > 0) {
                        await supabase.from('aula_cursos').delete().eq('aula_id', aula.id);
                        await supabase.from('aula_cursos').insert(
                            bulkEditFields.cursos.map(c => ({ aula_id: aula.id, curso: c }))
                        );
                    }
                }
            } else if (bulkEditTarget === 'evento' && selectedEventosIds.length > 0) {
                const { data: eventosAtuais } = await supabase
                    .from('eventos_manutencao')
                    .select('*')
                    .in('id', selectedEventosIds);

                for (const evento of (eventosAtuais || [])) {
                    const novaData = bulkEditFields.dataInicio
                        ? dayjs(bulkEditFields.dataInicio).startOf('day')
                        : dayjs(evento.data_inicio).startOf('day');
                    const novoLab  = bulkEditFields.laboratorio || evento.laboratorio;
                    const novoSlot = bulkEditFields.horario     || evento.horario_slot;

                    const [hInicio, hFim] = (novoSlot || '07:00-09:10').split('-');
                    const [hI, mI] = (hInicio || '07:00').split(':').map(Number);
                    const [hF, mF] = (hFim || '09:10').split(':').map(Number);

                    const eventoUpdates = {};
                    if (bulkEditFields.assunto.trim())     eventoUpdates.titulo     = bulkEditFields.assunto.trim();
                    if (bulkEditFields.observacoes.trim()) eventoUpdates.descricao  = bulkEditFields.observacoes.trim();
                    if (bulkEditFields.tipoEvento)         eventoUpdates.tipo       = bulkEditFields.tipoEvento;
                    if (mudandoLab)                        eventoUpdates.laboratorio = novoLab;
                    if (mudandoHorario)                    eventoUpdates.horario_slot = novoSlot;
                    if (mudandoAgendamento) {
                        eventoUpdates.data_inicio = novaData.hour(hI).minute(mI).second(0).toISOString();
                        eventoUpdates.data_fim    = novaData.hour(hF).minute(mF).second(0).toISOString();
                    }
                    eventoUpdates.updated_at = new Date().toISOString();

                    if (Object.keys(eventoUpdates).length > 0) {
                        const { error: evErr } = await supabase.from('eventos_manutencao').update(eventoUpdates).eq('id', evento.id);
                        if (evErr) throw evErr;
                        await registrarLogEdicao({ title: evento.titulo, assunto: evento.titulo, laboratorio: evento.laboratorio }, userInfo, 'eventos_manutencao');
                    }
                }
            }

            const totalAlterados = bulkEditTarget === 'aula' ? selectedAulasIds.length : selectedEventosIds.length;
            setFeedback({ open: true, message: `${totalAlterados} ${bulkEditTarget === 'aula' ? 'aula(s)' : 'evento(s)'} atualizado(s) com sucesso!`, severity: 'success' });
            setIsBulkEditModalOpen(false);
            setBulkEditFields({ assunto: '', observacoes: '', cursos: [], dataInicio: null, laboratorio: '', horario: '', tipoAula: '', tipoEvento: '' });
            setBulkEditConflitos([]);
            if (bulkEditTarget === 'aula') setSelectedAulasIds([]);
            else setSelectedEventosIds([]);
            
            // se não restou nada selecionado, sai do modo seleção
            if ((bulkEditTarget === 'aula' ? 0 : selectedAulasIds.length) + (bulkEditTarget === 'evento' ? 0 : selectedEventosIds.length) === 0) {
                setIsSelectionMode(false);
            }
            fetchDados();
        } catch (e) {
            console.error(e);
            setFeedback({ open: true, message: `Erro ao editar ${bulkEditTarget === 'aula' ? 'aulas' : 'eventos'}.`, severity: 'error' });
        } finally {
            setBulkEditLoading(false);
        }
    };


    return (
        <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="pt-br">
            <Container maxWidth="xl" sx={{ mt: 4, mb: 4, color: 'text.primary' }}>
                <Paper
                    elevation={3}
                    sx={{
                        p: 2,
                        mb: 3,
                        borderRadius: 2,
                        position: { md: 'sticky' },
                        top: { md: 8 },
                        zIndex: { md: 10 },
                        bgcolor: theme.palette.mode === 'dark' ? 'rgba(19, 24, 38, 0.88)' : 'rgba(255, 255, 255, 0.88)',
                        backdropFilter: 'blur(10px)',
                    }}
                >
                    <Grid container spacing={2} alignItems="center">
                        <Grid size={{ xs: 12, md: 3 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                <Typography variant="h5" fontWeight="bold" color="primary" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <CalendarIcon /> Cronograma
                                </Typography>
                                {viewMode === 'day' && (
                                    <Button variant="outlined" size="small" onClick={handleBackToWeek} startIcon={<ViewWeekIcon />}>
                                        Voltar à Semana
                                    </Button>
                                )}
                            </Box>
                        </Grid>
                        <Grid size={{ xs: 12, md: 4 }} sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 1 }}>
                            <Tooltip title={viewMode === 'day' ? "Dia Anterior" : "Semana Anterior"}><IconButton onClick={handlePrev}><ChevronLeft /></IconButton></Tooltip>
                            <Button variant="outlined" size="small" onClick={handleToday} startIcon={<TodayIcon />}>Hoje</Button>
                            
                            <Box sx={{ position: 'relative' }}>
                                <Typography 
                                    variant="h6" 
                                    sx={{ minWidth: 220, textAlign: 'center', fontWeight: 'medium', cursor: 'pointer', '&:hover': { color: 'primary.main' } }} 
                                    onClick={() => setIsPickerOpen(true)}
                                >
                                    {viewMode === 'week' 
                                        ? `${weekStart.format('DD MMM')} - ${weekEnd.format('DD MMM YYYY')}`
                                        : currentDate.format('dddd, DD [de] MMMM [de] YYYY')
                                    }
                                </Typography>
                                <DatePicker 
                                    enableAccessibleFieldDOMStructure={false} // <--- CORREÇÃO AQUI
                                    open={isPickerOpen}
                                    onClose={() => setIsPickerOpen(false)}
                                    onOpen={() => setIsPickerOpen(true)}
                                    value={currentDate}
                                    onChange={(val) => { if(val) { setCurrentDate(dayjs(val)); setIsPickerOpen(false); setSearchParams({ date: dayjs(val).format('YYYY-MM-DD') }); } }}
                                    slots={{ textField: () => null }}
                                />
                            </Box>
                            
                            <Tooltip title={viewMode === 'day' ? "Próximo Dia" : "Próxima Semana"}><IconButton onClick={handleNext}><ChevronRight /></IconButton></Tooltip>
                        </Grid>
                        <Grid size={{ xs: 12, md: 5 }} sx={{ display: 'flex', justifyContent: { xs: 'center', md: 'flex-end' }, gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                            <FormControl size="small" sx={{ minWidth: 130 }}>
                                <InputLabel>Exibir Tipo</InputLabel>
                                <Select
                                    value={filtros.tipoConteudo || 'todos'}
                                    onChange={(e) => setFiltros({...filtros, tipoConteudo: e.target.value})}
                                    label="Exibir Tipo"
                                >
                                    <MenuItem value="todos">📅 Todos</MenuItem>
                                    <MenuItem value="aula">🎓 Aulas</MenuItem>
                                    <MenuItem value="revisao">📖 Revisões</MenuItem>
                                    <MenuItem value="prova">📝 Provas</MenuItem>
                                    <MenuItem value="evento">🛠️ Eventos / Manutenção</MenuItem>
                                    {userInfo?.role === 'coordenador' && (
                                        <MenuItem value="pendente">⏳ Pendentes de Aprovação</MenuItem>
                                    )}
                                </Select>
                            </FormControl>

                            <Tooltip title="Compartilhar resumo da semana no WhatsApp">
                                <Button
                                    variant="outlined"
                                    size="small"
                                    startIcon={<ShareIcon />}
                                    onClick={() => compartilharSemanaWhatsApp(aulasFiltradas, currentDate)}
                                >
                                    Semana
                                </Button>
                            </Tooltip>

                            <Button variant={filtrosVisiveis ? "contained" : "outlined"} startIcon={<FilterListIcon />} onClick={() => setFiltrosVisiveis(!filtrosVisiveis)}>Outros Filtros</Button>
                            <Button
                                variant="outlined"
                                size="small"
                                onClick={() => {
                                    setNomeNovaVisao('');
                                    setSalvarVisaoOpen(true);
                                }}
                            >
                                Salvar visão
                            </Button>

                            {(!userInfo || userInfo?.role === 'visualizador') && (
                                filtros.cursos.length > 0 || filtros.turno.length > 0 ? (
                                    <Chip
                                        color="primary"
                                        variant="outlined"
                                        label={`Minha Turma: ${[filtros.cursos[0], filtros.turno[0]].filter(Boolean).join(' · ')}`}
                                        onDelete={() => {
                                            localStorage.removeItem('cronolab_minha_turma');
                                            setFiltros((prev) => ({ ...prev, cursos: [], turno: [] }));
                                            setSearchParams((prev) => {
                                                const next = new URLSearchParams(prev);
                                                next.delete('curso');
                                                next.delete('turno');
                                                return next;
                                            });
                                        }}
                                        onClick={() => {
                                            setTurmaCursoSel(filtros.cursos[0] || '');
                                            setTurmaTurnoSel(filtros.turno[0] || '');
                                            setMinhaTurmaOpen(true);
                                        }}
                                    />
                                ) : (
                                    <Button
                                        variant="outlined"
                                        color="primary"
                                        size="small"
                                        onClick={() => setMinhaTurmaOpen(true)}
                                    >
                                        🎓 Minha Turma
                                    </Button>
                                )
                            )}
                            
                            {userInfo?.role === 'coordenador' && (
                                <Tooltip title={abaCalendario === 'grade' ? "A seleção em lote está disponível na visão de Cronograma em cartões" : "Gerenciamento em Massa"}>
                                    <span>
                                        <Button 
                                            onClick={() => setIsSelectionMode(!isSelectionMode)} 
                                            variant={isSelectionMode ? "contained" : "outlined"} 
                                            color="secondary" 
                                            disabled={abaCalendario === 'grade'}
                                            startIcon={isSelectionMode ? <CloseIcon /> : <CheckBoxIcon />}
                                        >
                                            {isSelectionMode ? "Cancelar" : "Selecionar"}
                                        </Button>
                                    </span>
                                </Tooltip>
                            )}
                            
                            {userInfo?.role === 'coordenador' && (
                                <>
                                    <Button 
                                        variant="contained" 
                                        startIcon={<AddIcon />} 
                                        onClick={() => setIsAddModalOpen(true)}
                                    >
                                        Nova Aula
                                    </Button>
                                    <Button 
                                        variant="outlined" 
                                        color="primary"
                                        startIcon={<EventIcon />} 
                                        onClick={() => setIsEventModalOpen(true)}
                                    >
                                        Novo Evento
                                    </Button>
                                </>
                            )}
                        </Grid>
                    </Grid>

                    <Fade in={isSelectionMode}>
                        <Box sx={{ mt: 2, p: 1, bgcolor: theme.palette.mode === 'dark' ? 'rgba(144, 202, 249, 0.1)' : '#e3f2fd', borderRadius: 1, display: isSelectionMode ? 'flex' : 'none', alignItems: 'center', justifyContent: 'space-between', border: '1px solid', borderColor: 'primary.main' }}>
                            <Typography variant="body2" sx={{ ml: 1 }}>
                                {selectedAulasIds.length + selectedEventosIds.length} item(ns) selecionado(s)
                                {selectedAulasIds.length > 0 && selectedEventosIds.length > 0 && ` (${selectedAulasIds.length} aula(s), ${selectedEventosIds.length} evento(s))`}
                            </Typography>
                            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                                <Button 
                                    size="small" 
                                    variant="outlined" 
                                    color="primary" 
                                    startIcon={<EditIcon />} 
                                    disabled={selectedAulasIds.length === 0} 
                                    onClick={() => { 
                                        setBulkEditTarget('aula');
                                        setBulkEditFields({ assunto: '', observacoes: '', cursos: [], dataInicio: null, laboratorio: '', horario: '', tipoAula: '', tipoEvento: '' }); 
                                        setBulkEditConflitos([]); 
                                        setIsBulkEditModalOpen(true); 
                                    }}
                                >
                                    Editar Aulas ({selectedAulasIds.length})
                                </Button>
                                <Button 
                                    size="small" 
                                    variant="outlined" 
                                    color="secondary" 
                                    startIcon={<EventIcon />} 
                                    disabled={selectedEventosIds.length === 0} 
                                    onClick={() => { 
                                        setBulkEditTarget('evento');
                                        setBulkEditFields({ assunto: '', observacoes: '', cursos: [], dataInicio: null, laboratorio: '', horario: '', tipoAula: '', tipoEvento: '' }); 
                                        setBulkEditConflitos([]); 
                                        setIsBulkEditModalOpen(true); 
                                    }}
                                >
                                    Editar Eventos ({selectedEventosIds.length})
                                </Button>
                                <Button 
                                    size="small" 
                                    variant="outlined" 
                                    color="success" 
                                    startIcon={<ShareIcon />} 
                                    disabled={(selectedAulasIds.length + selectedEventosIds.length) === 0} 
                                    onClick={() => {
                                        const aulasSel = aulas.filter(a => selectedAulasIds.includes(a.id));
                                        const eventosSel = eventos.filter(ev => selectedEventosIds.includes(ev.id));
                                        compartilharSelecionadosWhatsApp(aulasSel, eventosSel);
                                    }}
                                >
                                    Compartilhar ({selectedAulasIds.length + selectedEventosIds.length})
                                </Button>
                                <Button 
                                    size="small" 
                                    variant="contained" 
                                    color="error" 
                                    startIcon={<DeleteIcon />} 
                                    disabled={(selectedAulasIds.length + selectedEventosIds.length) === 0} 
                                    onClick={() => setIsBulkDeleteModalOpen(true)}
                                >
                                    Excluir Selecionados ({selectedAulasIds.length + selectedEventosIds.length})
                                </Button>
                            </Box>
                        </Box>
                    </Fade>

                    <Collapse in={filtrosVisiveis}>
                        <Paper 
                            elevation={4} 
                            sx={{ 
                                mt: 2, 
                                p: { xs: 2.5, sm: 3 }, 
                                borderRadius: 3, 
                                background: theme.palette.mode === 'dark' ? 'rgba(30, 41, 59, 0.95)' : '#ffffff',
                                border: '1px solid',
                                borderColor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
                                boxShadow: '0 10px 30px rgba(0,0,0,0.08)'
                            }}
                        >
                            <Box sx={{ mb: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <FilterListIcon color="primary" />
                                    <Typography variant="subtitle2" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                        Filtros Avançados & Perspectiva
                                    </Typography>
                                </Box>
                                <ToggleButtonGroup
                                    value={perspectiva}
                                    exclusive
                                    onChange={(_, novoValor) => novoValor && setPerspectiva(novoValor)}
                                    size="small"
                                    sx={{ width: { xs: '100%', sm: 'auto' } }}
                                >
                                    <ToggleButton value="ocupados" color="error" sx={{ flex: 1, py: 0.75, px: 1.5, fontWeight: 700, whiteSpace: 'nowrap' }}>
                                        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                                            <span>🔴</span>
                                            <span>Ocupados</span>
                                        </Box>
                                    </ToggleButton>
                                    <ToggleButton value="livres" color="success" sx={{ flex: 1, py: 0.75, px: 1.5, fontWeight: 700, whiteSpace: 'nowrap' }}>
                                        <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                                            <span>🟢</span>
                                            <span>Livres</span>
                                        </Box>
                                    </ToggleButton>
                                    <ToggleButton value="todos" sx={{ flex: 1, py: 0.75, px: 1.5, fontWeight: 700, whiteSpace: 'nowrap' }}>
                                        Todos
                                    </ToggleButton>
                                </ToggleButtonGroup>
                            </Box>

                            <Grid container spacing={2} alignItems="center" sx={{ flexWrap: 'wrap', width: '100%' }}>
                                <Grid size={{ xs: 12, sm: 12, md: 3 }} sx={{ width: '100%', flexBasis: { xs: '100%', md: '25%' } }}>
                                    <Tooltip title={abaCalendario === 'grade' ? "Filtro de Assunto não se aplica à Grade de Disponibilidade" : ""}>
                                        <TextField inputRef={buscaAssuntoRef} fullWidth size="small" label="Buscar Assunto" disabled={abaCalendario === 'grade'} value={filtros.assunto} onChange={(e) => setFiltros({...filtros, assunto: e.target.value})} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
                                    </Tooltip>
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6, md: 3 }} sx={{ width: '100%', flexBasis: { xs: '100%', sm: '50%', md: '25%' } }}>
                                    <FormControl fullWidth size="small" sx={{ minWidth: { xs: '100%', sm: 170 }, width: '100%' }}>
                                        <InputLabel shrink>Laboratórios</InputLabel>
                                        <Select 
                                            multiple 
                                            value={filtros.laboratorio} 
                                            onChange={(e) => setFiltros({...filtros, laboratorio: e.target.value})} 
                                            input={<OutlinedInput notched label="Laboratórios" />} 
                                            renderValue={(selected) => {
                                                if (!selected || selected.length === 0) return <span style={{ opacity: 0.7 }}>Todos os Labs</span>;
                                                return (
                                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                        {selected.map(v => (
                                                            <Chip 
                                                                key={v} 
                                                                label={v} 
                                                                title={v}
                                                                size="small" 
                                                                color="primary"
                                                                sx={{ height: 24, fontWeight: 600, maxWidth: '100%' }} 
                                                            />
                                                        ))}
                                                    </Box>
                                                );
                                            }}
                                            MenuProps={{
                                                PaperProps: {
                                                    sx: {
                                                        maxHeight: 320,
                                                        maxWidth: { xs: '90vw', sm: 400 },
                                                        '& .MuiMenuItem-root': { fontSize: '0.875rem', py: 1, whiteSpace: 'normal', wordBreak: 'break-word' }
                                                    }
                                                }
                                            }}
                                        >
                                            {labsAtivos.map(l => <MenuItem key={l.id} value={l.name}>{l.name}</MenuItem>)}
                                        </Select>
                                    </FormControl>
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6, md: 3 }} sx={{ width: '100%', flexBasis: { xs: '100%', sm: '50%', md: '25%' } }}>
                                    <Tooltip title={abaCalendario === 'grade' ? "Filtro de Cursos não se aplica à Grade de Disponibilidade" : ""}>
                                        <FormControl fullWidth size="small" disabled={abaCalendario === 'grade'} sx={{ minWidth: { xs: '100%', sm: 150 }, width: '100%' }}>
                                            <InputLabel shrink>Cursos</InputLabel>
                                            <Select 
                                                multiple 
                                                value={filtros.cursos} 
                                                onChange={(e) => setFiltros({...filtros, cursos: e.target.value})} 
                                                input={<OutlinedInput notched label="Cursos" />} 
                                                renderValue={(selected) => {
                                                    if (!selected || selected.length === 0) return <span style={{ opacity: 0.7 }}>Todos os Cursos</span>;
                                                    return (
                                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                            {selected.map(v => {
                                                                const cursoLabel = LISTA_CURSOS.find(lc => lc.value === v)?.label || v;
                                                                return (
                                                                    <Chip 
                                                                        key={v} 
                                                                        label={cursoLabel} 
                                                                        title={cursoLabel}
                                                                        size="small" 
                                                                        color="secondary"
                                                                        sx={{ height: 24, fontWeight: 600, maxWidth: '100%' }} 
                                                                    />
                                                                );
                                                            })}
                                                        </Box>
                                                    );
                                                }}
                                                MenuProps={{
                                                    PaperProps: {
                                                        sx: {
                                                            maxHeight: 320,
                                                            maxWidth: { xs: '90vw', sm: 400 },
                                                            '& .MuiMenuItem-root': { fontSize: '0.875rem', py: 1, whiteSpace: 'normal', wordBreak: 'break-word' }
                                                        }
                                                    }
                                                }}
                                            >
                                                {LISTA_CURSOS.map(c => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
                                            </Select>
                                        </FormControl>
                                    </Tooltip>
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6, md: 1.5 }} sx={{ width: '100%', flexBasis: { xs: '100%', sm: '50%', md: '12.5%' } }}>
                                    <Tooltip title={abaCalendario === 'grade' ? "Filtro de Turno não se aplica à Grade de Disponibilidade" : ""}>
                                        <FormControl fullWidth size="small" disabled={abaCalendario === 'grade'} sx={{ minWidth: { xs: '100%', sm: 130 }, width: '100%' }}>
                                            <InputLabel shrink>Turno</InputLabel>
                                            <Select 
                                                multiple 
                                                value={filtros.turno} 
                                                onChange={(e) => setFiltros({...filtros, turno: e.target.value})} 
                                                input={<OutlinedInput notched label="Turno" />} 
                                                renderValue={(selected) => {
                                                    if (!selected || selected.length === 0) return <span style={{ opacity: 0.7 }}>Todos</span>;
                                                    return (
                                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                            {selected.map(v => (
                                                                <Chip key={v} label={v} size="small" sx={{ height: 22, fontWeight: 600 }} />
                                                            ))}
                                                        </Box>
                                                    );
                                                }}
                                            >
                                                <MenuItem value="Manhã">🌅 Manhã</MenuItem>
                                                <MenuItem value="Tarde">☀️ Tarde</MenuItem>
                                                <MenuItem value="Noite">🌙 Noite</MenuItem>
                                            </Select>
                                        </FormControl>
                                    </Tooltip>
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6, md: 1.5 }} sx={{ width: '100%', flexBasis: { xs: '100%', sm: '50%', md: '12.5%' } }}>
                                    <Button fullWidth variant="outlined" color="error" onClick={limparFiltros} startIcon={<ClearAllIcon />} sx={{ height: '40px', fontWeight: 700, minWidth: 110 }}>
                                        Limpar
                                    </Button>
                                </Grid>
                            </Grid>
                        </Paper>
                    </Collapse>
                </Paper>

                <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' }, gap: 2, mb: 3 }}>
                    <Tabs
                        value={abaCalendario}
                        onChange={(_, v) => setAbaCalendario(v)}
                        variant="fullWidth"
                        sx={{
                            bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
                            p: 0.5,
                            borderRadius: 2,
                            '& .MuiTab-root': { fontWeight: 700, borderRadius: 1.5, minHeight: 44 }
                        }}
                    >
                        <Tab value="semana" label="Visão Cronograma" />
                        <Tab value="grade" label={<Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}><span aria-hidden="true">🟢</span> Grade Disponibilidade</Box>} />
                    </Tabs>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 0.75 }}>
                        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                            {visoesSalvas.map((v) => (
                                <Chip
                                    key={v.id}
                                    size="small"
                                    variant="outlined"
                                    color="primary"
                                    label={v.nome}
                                    onClick={() => setFiltros(v.filtros)}
                                    onDelete={() => {
                                        const next = visoesSalvas.filter((x) => x.id !== v.id);
                                        setVisoesSalvas(next);
                                        localStorage.setItem('cronolab_visoes_salvas', JSON.stringify(next));
                                    }}
                                />
                            ))}
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, ml: 'auto' }}>
                            <Chip
                                size="small"
                                variant={legendaAberta ? 'filled' : 'outlined'}
                                label="Legenda"
                                onClick={() => setLegendaAberta((prev) => !prev)}
                            />
                            {dadosOfflineEm && (
                                <Chip size="small" color="warning" variant="outlined" label={`Offline · Dados de ${dadosOfflineEm}`} />
                            )}
                            <Typography variant="caption" color="text.secondary" role="status" aria-live="polite">
                                {aulasFiltradas.length} aula(s) no filtro atual
                            </Typography>
                        </Box>
                    </Box>

                    <Collapse in={legendaAberta}>
                        <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f8fafc', display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                            <Chip size="small" label="Listras = Pendente" sx={{ border: '1px dashed #ed6c02', fontWeight: 600 }} />
                            <Chip size="small" label="Pontilhado = Revisão" sx={{ border: '2px dotted #9c27b0', fontWeight: 600 }} />
                            <Chip size="small" label="Borda dupla = Prova" sx={{ border: '3px double #f44336', fontWeight: 600 }} />
                            <Chip size="small" label="Bloco cinza = Manutenção / Bloqueio" sx={{ bgcolor: 'rgba(100,116,139,0.2)', fontWeight: 600 }} />
                            <Typography variant="caption" color="text.secondary">
                                As cores da borda esquerda representam o curso da aula.
                            </Typography>
                        </Box>
                    </Collapse>

                    <Dialog open={salvarVisaoOpen} onClose={() => setSalvarVisaoOpen(false)} maxWidth="xs" fullWidth>
                        <DialogTitle>Salvar visão atual</DialogTitle>
                        <DialogContent>
                            <TextField
                                autoFocus
                                fullWidth
                                size="small"
                                label="Nome da visão (ex: Noturno + Enfermagem)"
                                value={nomeNovaVisao}
                                onChange={(e) => setNomeNovaVisao(e.target.value)}
                                sx={{ mt: 1 }}
                            />
                        </DialogContent>
                        <DialogActions>
                            <Button onClick={() => setSalvarVisaoOpen(false)}>Cancelar</Button>
                            <Button
                                variant="contained"
                                disabled={!nomeNovaVisao.trim()}
                                onClick={() => {
                                    const nova = {
                                        id: String(Date.now()),
                                        nome: nomeNovaVisao.trim(),
                                        filtros,
                                    };
                                    const next = [...visoesSalvas, nova];
                                    setVisoesSalvas(next);
                                    localStorage.setItem('cronolab_visoes_salvas', JSON.stringify(next));
                                    setSalvarVisaoOpen(false);
                                }}
                            >
                                Salvar
                            </Button>
                        </DialogActions>
                    </Dialog>

                    {abaCalendario === 'grade' && (
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', justifyContent: { xs: 'center', sm: 'flex-end' }, p: 1.5, bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f8fafc', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                            <Chip label="🎓 Aula Aprovada" size="small" sx={{ bgcolor: 'rgba(76, 175, 80, 0.15)', color: '#2e7d32', fontWeight: 700, border: '1px solid #4caf50' }} />
                            <Chip label="⏳ Pendente" size="small" sx={{ bgcolor: 'rgba(237, 108, 2, 0.15)', color: '#d32f2f', fontWeight: 700, border: '1px dashed #ed6c02' }} />
                            <Chip label="📝 Prova" size="small" sx={{ bgcolor: 'rgba(244, 67, 54, 0.15)', color: '#c62828', fontWeight: 700, border: '1px solid #f44336' }} />
                        </Box>
                    )}
                </Box>

                {abaCalendario === 'grade' && (
                    <Box sx={{ mb: 3 }}>
                        <GradeDisponibilidade
                            aulas={aulasFiltradas}
                            eventos={eventosFiltrados}
                            dataFoco={currentDate.format('YYYY-MM-DD')}
                            tiposLab={filtros.laboratorio}
                            perspectivaFiltro={perspectiva}
                            isCoordenador={userInfo?.role === 'coordenador'}
                            onEditAula={(aula) => { setAulaParaAcao(aula); setIsEditModalOpen(true); }}
                            onDeleteAula={handleExcluirAulaComDesfazer}
                            onEditEvento={(evento) => { setEventoParaAcao(evento); setIsEventModalOpen(true); }}
                            onDeleteEvento={handleExcluirEventoComDesfazer}
                            onCelulaClick={({ labNome, horario, ocupado }) => {
                                if (ocupado) return;
                                if (userInfo?.role === 'coordenador' || userInfo?.role === 'tecnico') {
                                    setQuickBookData({
                                        data: currentDate.format('YYYY-MM-DD'),
                                        labNome,
                                        horario,
                                    });
                                }
                            }}
                        />
                    </Box>
                )}

                {abaCalendario === 'semana' && (loading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>
                ) : (() => {
                    const filtroAtivo = filtros.laboratorio.length > 0 || filtros.cursos.length > 0
                        || filtros.turno.length > 0 || !!filtros.assunto
                        || (filtros.tipoConteudo && filtros.tipoConteudo !== 'todos');
                    const aulasPorDia = {};
                    aulasFiltradas.forEach((a) => {
                        const k = dayjs(a.start).format('YYYY-MM-DD');
                        if (!aulasPorDia[k]) aulasPorDia[k] = [];
                        aulasPorDia[k].push(a);
                    });
                    const eventosPorDia = {};
                    eventosFiltrados.forEach((ev) => {
                        const k = dayjs(ev.start).format('YYYY-MM-DD');
                        if (!eventosPorDia[k]) eventosPorDia[k] = [];
                        eventosPorDia[k].push(ev);
                    });
                    return (
                        <DndContext sensors={dndSensors} onDragEnd={handleDragEnd}>
                        <Grid
                            container
                            spacing={1.5}
                            onTouchStart={(e) => {
                                if (viewMode !== 'day' || !e.touches?.[0]) return;
                                e.currentTarget.dataset.touchX = String(e.touches[0].clientX);
                                e.currentTarget.dataset.touchY = String(e.touches[0].clientY);
                            }}
                            onTouchEnd={(e) => {
                                if (viewMode !== 'day' || !e.changedTouches?.[0]) return;
                                const startX = Number(e.currentTarget.dataset.touchX || 0);
                                const startY = Number(e.currentTarget.dataset.touchY || 0);
                                const dx = e.changedTouches[0].clientX - startX;
                                const dy = e.changedTouches[0].clientY - startY;
                                if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                                    if (dx < 0) handleNext();
                                    else handlePrev();
                                }
                            }}
                        >
                            {daysToShow.map((day) => {
                                const dayKey = day.format('YYYY-MM-DD');
                                return (
                                <DayColumn
                                    key={dayKey}
                                    day={day}
                                    viewMode={viewMode}
                                    aulasDay={aulasPorDia[dayKey] || []}
                                    eventosDay={eventosPorDia[dayKey] || []}
                                    aulasFiltradas={aulasFiltradas}
                                    eventosFiltrados={eventosFiltrados}
                                    periodosBloqueio={periodosBloqueio}
                                    filtroAtivo={filtroAtivo}
                                    userInfo={userInfo}
                                    theme={theme}
                                    handleDayClick={handleDayClick}
                                    setEventoParaAcao={setEventoParaAcao}
                                    setIsEventModalOpen={setIsEventModalOpen}
                                    fetchDados={fetchDados}
                                    setAulaParaAcao={setAulaParaAcao}
                                    setIsEditModalOpen={setIsEditModalOpen}
                                    setIsDeleteModalOpen={setIsDeleteModalOpen}
                                    setIsAddModalOpen={setIsAddModalOpen}
                                    handleExcluirAulaComDesfazer={handleExcluirAulaComDesfazer}
                                    handleExcluirEventoComDesfazer={handleExcluirEventoComDesfazer}
                                    isSelectionMode={isSelectionMode}
                                    selectedAulasIds={selectedAulasIds}
                                    setSelectedAulasIds={setSelectedAulasIds}
                                    selectedEventosIds={selectedEventosIds}
                                    setSelectedEventosIds={setSelectedEventosIds}
                                />
                                );
                            })}
                        </Grid>
                        </DndContext>
                    );
                })())}

                {/* MODAIS */}
                <Dialog open={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} maxWidth="md" fullWidth>
                    <DialogTitle sx={{ m: 0, p: 2, bgcolor: 'primary.main', color: 'white' }}>
                        Agendar Nova Aula 
                        <IconButton onClick={() => setIsAddModalOpen(false)} sx={{ position: 'absolute', right: 8, top: 8, color: 'white' }}><CloseIcon /></IconButton>
                    </DialogTitle>
                    <DialogContent sx={{ mt: 2 }}>
                        <ProporAulaForm userInfo={userInfo} currentUser={userInfo?.uid ? { uid: userInfo.uid } : null} initialDate={aulaParaAcao?.dataInicio} onCancel={() => setIsAddModalOpen(false)} onSuccess={() => { setIsAddModalOpen(false); fetchDados(); }} />
                    </DialogContent>
                </Dialog>

                <Dialog open={isEventModalOpen} onClose={() => setIsEventModalOpen(false)} maxWidth="md" fullWidth>
                    <DialogTitle sx={{ m: 0, p: 2, bgcolor: 'secondary.main', color: 'white' }}>
                        {eventoParaAcao?.id ? "Editar Evento" : "Novo Evento"}
                        <IconButton onClick={() => setIsEventModalOpen(false)} sx={{ position: 'absolute', right: 8, top: 8, color: 'white' }}><CloseIcon /></IconButton>
                    </DialogTitle>
                    <DialogContent sx={{ mt: 2 }}>
                        <ProporEventoForm userInfo={userInfo} currentUser={userInfo?.uid ? { uid: userInfo.uid } : null} eventoId={eventoParaAcao?.id} initialDate={eventoParaAcao?.dataInicio} onCancel={() => setIsEventModalOpen(false)} onSuccess={() => { setIsEventModalOpen(false); fetchDados(); }} />
                    </DialogContent>
                </Dialog>

                <Dialog open={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} maxWidth="md" fullWidth>
                    <DialogTitle sx={{ m: 0, p: 2, bgcolor: 'primary.main', color: 'white' }}>
                        Editar Aula
                        <IconButton onClick={() => setIsEditModalOpen(false)} sx={{ position: 'absolute', right: 8, top: 8, color: 'white' }}><CloseIcon /></IconButton>
                    </DialogTitle>
                    <DialogContent sx={{ mt: 2 }}>
                        <ProporAulaForm userInfo={userInfo} currentUser={userInfo?.uid ? { uid: userInfo.uid } : null} aulaId={aulaParaAcao?.id} onCancel={() => setIsEditModalOpen(false)} onSuccess={() => { setIsEditModalOpen(false); fetchDados(); }} />
                    </DialogContent>
                </Dialog>

                <Dialog open={atalhosOpen} onClose={() => setAtalhosOpen(false)} maxWidth="xs" fullWidth>
                    <DialogTitle>⌨️ Atalhos de Teclado</DialogTitle>
                    <DialogContent>
                        <Box component="ul" sx={{ pl: 2.5, m: 0, '& li': { mb: 0.8 } }}>
                            <li><strong>T</strong> — Ir para Hoje</li>
                            <li><strong>← / →</strong> — Semana ou dia anterior / seguinte</li>
                            <li><strong>D / S</strong> — Alternar visão Dia / Semana</li>
                            <li><strong>N</strong> — Nova aula</li>
                            <li><strong>/</strong> — Buscar por assunto</li>
                            <li><strong>Ctrl + K</strong> — Busca rápida (Command Palette)</li>
                            <li><strong>?</strong> — Abrir ou fechar esta ajuda</li>
                        </Box>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setAtalhosOpen(false)}>Fechar</Button>
                    </DialogActions>
                </Dialog>

                <Dialog open={minhaTurmaOpen} onClose={() => setMinhaTurmaOpen(false)} maxWidth="xs" fullWidth>
                    <DialogTitle>🎓 Minha Turma</DialogTitle>
                    <DialogContent>
                        <DialogContentText sx={{ mb: 2 }}>
                            Escolha seu curso e turno para filtrar o calendário automaticamente nas próximas visitas.
                        </DialogContentText>
                        <FormControl fullWidth size="small" sx={{ mb: 2 }}>
                            <InputLabel>Curso</InputLabel>
                            <Select
                                label="Curso"
                                value={turmaCursoSel}
                                onChange={(e) => setTurmaCursoSel(e.target.value)}
                            >
                                <MenuItem value="">Todos os cursos</MenuItem>
                                {LISTA_CURSOS.map((c) => (
                                    <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                        <FormControl fullWidth size="small">
                            <InputLabel>Turno</InputLabel>
                            <Select
                                label="Turno"
                                value={turmaTurnoSel}
                                onChange={(e) => setTurmaTurnoSel(e.target.value)}
                            >
                                <MenuItem value="">Todos os turnos</MenuItem>
                                <MenuItem value="matutino">Matutino</MenuItem>
                                <MenuItem value="vespertino">Vespertino</MenuItem>
                                <MenuItem value="noturno">Noturno</MenuItem>
                            </Select>
                        </FormControl>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setMinhaTurmaOpen(false)}>Cancelar</Button>
                        <Button
                            variant="contained"
                            onClick={() => {
                                localStorage.setItem('cronolab_minha_turma', JSON.stringify({ curso: turmaCursoSel, turno: turmaTurnoSel }));
                                setFiltros((prev) => ({
                                    ...prev,
                                    cursos: turmaCursoSel ? [turmaCursoSel] : [],
                                    turno: turmaTurnoSel ? [turmaTurnoSel] : [],
                                }));
                                setSearchParams((prev) => {
                                    const next = new URLSearchParams(prev);
                                    if (turmaCursoSel) next.set('curso', turmaCursoSel); else next.delete('curso');
                                    if (turmaTurnoSel) next.set('turno', turmaTurnoSel); else next.delete('turno');
                                    return next;
                                });
                                setMinhaTurmaOpen(false);
                            }}
                        >
                            Salvar Filtro
                        </Button>
                    </DialogActions>
                </Dialog>

                <DialogConfirmacao 
                    open={isDeleteModalOpen} 
                    onClose={() => setIsDeleteModalOpen(false)} 
                    title={aulaParaAcao?.isRevisao ? "Excluir Revisão" : "Excluir Aula"}
                    loading={actionLoading} 
                    onConfirm={async () => { 
                        setActionLoading(true); 
                        try {
                            await registrarLogExclusao(aulaParaAcao, userInfo);
                            await supabase.from('aulas').delete().eq('id', aulaParaAcao.id); 
                            setIsDeleteModalOpen(false); 
                            fetchDados(); 
                            setFeedback({ open: true, message: aulaParaAcao?.isRevisao ? 'Revisão excluída com sucesso!' : 'Aula excluída com sucesso!', severity: 'success' });
                        } catch(e) { console.error(e); } 
                        finally { setActionLoading(false); } 
                    }} 
                />

                {/* ── Modal Edição em Lote ── */}
                <Dialog open={isBulkEditModalOpen} onClose={() => { setIsBulkEditModalOpen(false); setBulkEditConflitos([]); }} maxWidth="sm" fullWidth>
                    <DialogTitle>
                        {bulkEditTarget === 'aula' 
                            ? `Editar ${selectedAulasIds.length} Aula(s) Selecionada(s)` 
                            : `Editar ${selectedEventosIds.length} Evento(s) Selecionado(s)`}
                    </DialogTitle>
                    <DialogContent>
                        <DialogContentText sx={{ mb: 2 }}>
                            Preencha apenas os campos que deseja alterar. Campos em branco <strong>não serão modificados</strong>.
                            {bulkEditTarget === 'aula'
                                ? ' Data, laboratório e horário serão aplicados iguais a todas as aulas.'
                                : ' Data, laboratório e horário serão aplicados iguais a todos os eventos.'}
                        </DialogContentText>

                        {/* Alerta de conflitos encontrados */}
                        {bulkEditConflitos.length > 0 && (
                            <Alert severity="error" sx={{ mb: 2 }}>
                                <strong>Conflitos encontrados — não foi possível salvar:</strong>
                                {bulkEditConflitos.map((c, i) => (
                                    <Box key={i} sx={{ mt: 0.5, fontSize: '0.82rem' }}>
                                        • <strong>"{c.aulaEditada}"</strong> → {c.laboratorio} em {c.data} às {c.horario} já está ocupado por <strong>"{c.aulaConflito}"</strong>
                                    </Box>
                                ))}
                                <Box sx={{ mt: 1 }}>Corrija os campos e tente novamente.</Box>
                            </Alert>
                        )}

                        <Grid container spacing={2}>
                            {/* Campos de conteúdo */}
                            <Grid size={{ xs: 12 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight="bold">CONTEÚDO</Typography>
                            </Grid>
                            <Grid size={{ xs: 12, sm: 6 }}>
                                <TextField fullWidth size="small" label={bulkEditTarget === 'aula' ? "Novo Assunto (opcional)" : "Novo Título (opcional)"}
                                    value={bulkEditFields.assunto}
                                    onChange={(e) => setBulkEditFields(p => ({ ...p, assunto: e.target.value }))}
                                    placeholder="Deixe vazio para não alterar" />
                            </Grid>
                            <Grid size={{ xs: 12, sm: 6 }}>
                                <TextField fullWidth size="small" label={bulkEditTarget === 'aula' ? "Observações (opcional)" : "Descrição (opcional)"} multiline rows={1}
                                    value={bulkEditFields.observacoes}
                                    onChange={(e) => setBulkEditFields(p => ({ ...p, observacoes: e.target.value }))}
                                    placeholder="Deixe vazio para não alterar" />
                            </Grid>
                            {bulkEditTarget === 'aula' ? (
                                <>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <FormControl fullWidth size="small">
                                            <InputLabel>Cursos (opcional)</InputLabel>
                                            <Select multiple value={bulkEditFields.cursos}
                                                onChange={(e) => setBulkEditFields(p => ({ ...p, cursos: e.target.value }))}
                                                input={<OutlinedInput label="Cursos (opcional)" />}
                                                renderValue={(selected) => (
                                                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                        {selected.map(v => <Chip key={v} label={LISTA_CURSOS.find(c => c.value === v)?.label || v} size="small" />)}
                                                    </Box>
                                                )}>
                                                {LISTA_CURSOS.map(c => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
                                            </Select>
                                        </FormControl>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <FormControl fullWidth size="small">
                                            <InputLabel>Tipo de Atividade (opcional)</InputLabel>
                                            <Select value={bulkEditFields.tipoAula}
                                                onChange={(e) => setBulkEditFields(p => ({ ...p, tipoAula: e.target.value }))}
                                                label="Tipo de Atividade (opcional)">
                                                <MenuItem value=""><em>Não alterar</em></MenuItem>
                                                <MenuItem value="aula">📅 Aula Normal</MenuItem>
                                                <MenuItem value="revisao">📖 Revisão / Reforço</MenuItem>
                                                <MenuItem value="prova">📝 Prova</MenuItem>
                                            </Select>
                                        </FormControl>
                                    </Grid>
                                </>
                            ) : (
                                <Grid size={{ xs: 12, sm: 6 }}>
                                    <FormControl fullWidth size="small">
                                        <InputLabel>Tipo do Evento (opcional)</InputLabel>
                                        <Select value={bulkEditFields.tipoEvento}
                                            onChange={(e) => setBulkEditFields(p => ({ ...p, tipoEvento: e.target.value }))}
                                            label="Tipo do Evento (opcional)">
                                            <MenuItem value=""><em>Não alterar</em></MenuItem>
                                            <MenuItem value="Manutenção">🛠️ Manutenção</MenuItem>
                                            <MenuItem value="Feriado">🎉 Feriado</MenuItem>
                                            <MenuItem value="Evento">📅 Evento</MenuItem>
                                            <MenuItem value="Giro">🔄 Giro</MenuItem>
                                            <MenuItem value="Outro">📌 Outro</MenuItem>
                                        </Select>
                                    </FormControl>
                                </Grid>
                            )}

                            {/* Campos de agendamento */}
                            <Grid size={{ xs: 12 }} sx={{ mt: 1 }}>
                                <Divider />
                                <Typography variant="caption" color="text.secondary" fontWeight="bold" sx={{ mt: 1, display: 'block' }}>
                                    AGENDAMENTO — aplicado a {bulkEditTarget === 'aula' ? `todas as ${selectedAulasIds.length} aula(s)` : `todos os ${selectedEventosIds.length} evento(s)`}
                                </Typography>
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="pt-br">
                                    <DatePicker label="Nova Data (opcional)"
                                        value={bulkEditFields.dataInicio}
                                        onChange={(v) => setBulkEditFields(p => ({ ...p, dataInicio: v }))}
                                        slotProps={{ textField: { fullWidth: true, size: 'small', placeholder: 'Não alterar' } }} />
                                </LocalizationProvider>
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <FormControl fullWidth size="small">
                                    <InputLabel>Novo Laboratório (opcional)</InputLabel>
                                    <Select value={bulkEditFields.laboratorio}
                                        onChange={(e) => setBulkEditFields(p => ({ ...p, laboratorio: e.target.value }))}
                                        label="Novo Laboratório (opcional)">
                                        <MenuItem value=""><em>Não alterar</em></MenuItem>
                                        {labsAtivos.map(l => <MenuItem key={l.id} value={l.name}>{l.name}</MenuItem>)}
                                    </Select>
                                </FormControl>
                            </Grid>
                            <Grid size={{ xs: 12, sm: 4 }}>
                                <FormControl fullWidth size="small">
                                    <InputLabel>Novo Horário (opcional)</InputLabel>
                                    <Select value={bulkEditFields.horario}
                                        onChange={(e) => setBulkEditFields(p => ({ ...p, horario: e.target.value }))}
                                        label="Novo Horário (opcional)">
                                        <MenuItem value=""><em>Não alterar</em></MenuItem>
                                        {BLOCOS_HORARIO.map(b => <MenuItem key={b.value} value={b.value}>{b.label}</MenuItem>)}
                                    </Select>
                                </FormControl>
                            </Grid>
                        </Grid>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => { setIsBulkEditModalOpen(false); setBulkEditConflitos([]); }} disabled={bulkEditLoading}>Cancelar</Button>
                        <Button onClick={handleBulkEdit} variant="contained" disabled={bulkEditLoading}>
                            {bulkEditLoading 
                                ? <CircularProgress size={22} /> 
                                : `Salvar em ${bulkEditTarget === 'aula' ? `${selectedAulasIds.length} Aula(s)` : `${selectedEventosIds.length} Evento(s)`}`}
                        </Button>
                    </DialogActions>
                </Dialog>

                <DialogConfirmacao 
                    open={isBulkDeleteModalOpen} 
                    onClose={() => setIsBulkDeleteModalOpen(false)} 
                    title={`Excluir ${selectedAulasIds.length + selectedEventosIds.length} item(ns)?`} 
                    message="Tem certeza? Esta ação não pode ser desfeita."
                    confirmText="Excluir Tudo"
                    confirmColor="error"
                    loading={actionLoading} 
                    onConfirm={handleBulkDelete}
                />

                <Dialog open={Boolean(aulaDetalheDireto)} onClose={() => setAulaDetalheDireto(null)} maxWidth="sm" fullWidth>
                    {aulaDetalheDireto && (
                        <>
                            <DialogTitle>{aulaDetalheDireto.title || aulaDetalheDireto.assunto}</DialogTitle>
                            <DialogContent dividers>
                                <Typography variant="body2" gutterBottom>
                                    <strong>Laboratório:</strong> {aulaDetalheDireto.laboratorio || 'Não informado'}
                                </Typography>
                                <Typography variant="body2" gutterBottom>
                                    <strong>Horário:</strong> {dayjs(aulaDetalheDireto.start).format('DD/MM/YYYY HH:mm')} – {dayjs(aulaDetalheDireto.end).format('HH:mm')}
                                </Typography>
                                {aulaDetalheDireto.cursos?.length > 0 && (
                                    <Typography variant="body2" gutterBottom>
                                        <strong>Cursos:</strong> {aulaDetalheDireto.cursos.join(', ')}
                                    </Typography>
                                )}
                                {aulaDetalheDireto.observacoes && (
                                    <Typography variant="body2" sx={{ mt: 1 }}>
                                        <strong>Observações:</strong> {aulaDetalheDireto.observacoes}
                                    </Typography>
                                )}
                            </DialogContent>
                            <DialogActions>
                                <Button color="warning" onClick={() => { const a = aulaDetalheDireto; setAulaDetalheDireto(null); setAulaReportar(a); setReporteComentario(''); }}>
                                    Algo errado?
                                </Button>
                                <Button startIcon={<ShareIcon />} onClick={() => compartilharAulaWhatsApp(aulaDetalheDireto)}>
                                    WhatsApp
                                </Button>
                                {userInfo?.role === 'coordenador' && (
                                    <Button onClick={() => { setAulaParaAcao(aulaDetalheDireto); setAulaDetalheDireto(null); setIsEditModalOpen(true); }}>
                                        Editar
                                    </Button>
                                )}
                                <Button variant="contained" onClick={() => setAulaDetalheDireto(null)}>Fechar</Button>
                            </DialogActions>
                        </>
                    )}
                </Dialog>

                <Dialog open={Boolean(aulaDuplicar)} onClose={() => setAulaDuplicar(null)} maxWidth="xs" fullWidth>
                    <DialogTitle>Duplicar aula para próximas semanas</DialogTitle>
                    <DialogContent dividers>
                        <Typography variant="body2" fontWeight={700} gutterBottom>
                            {aulaDuplicar?.title || aulaDuplicar?.assunto} — {aulaDuplicar?.laboratorio}
                        </Typography>
                        <TextField
                            fullWidth
                            type="number"
                            size="small"
                            label="Quantas semanas repetir (+7 dias cada)"
                            value={semanasDuplicar}
                            onChange={(e) => setSemanasDuplicar(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
                            inputProps={{ min: 1, max: 8 }}
                            sx={{ mt: 1.5 }}
                        />
                        {aulaDuplicar && (
                            <Box sx={{ mt: 1.5 }}>
                                <Typography variant="caption" color="text.secondary" display="block">
                                    Datas previstas:
                                </Typography>
                                {Array.from({ length: semanasDuplicar }, (_, i) => (
                                    <Chip
                                        key={i}
                                        size="small"
                                        sx={{ mr: 0.5, mt: 0.5 }}
                                        label={dayjs(aulaDuplicar.start).add((i + 1) * 7, 'day').format('DD/MM/YYYY')}
                                    />
                                ))}
                            </Box>
                        )}
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setAulaDuplicar(null)} disabled={duplicando}>Cancelar</Button>
                        <Button
                            variant="contained"
                            disabled={duplicando}
                            onClick={async () => {
                                if (!aulaDuplicar) return;
                                setDuplicando(true);
                                let criadas = 0;
                                let conflitos = 0;
                                for (let i = 1; i <= semanasDuplicar; i++) {
                                    const novaIni = dayjs(aulaDuplicar.start).add(i * 7, 'day').toISOString();
                                    const novaFim = dayjs(aulaDuplicar.end || dayjs(aulaDuplicar.start).add(2, 'hour')).add(i * 7, 'day').toISOString();
                                    const { data: nova, error } = await supabase
                                        .from('aulas')
                                        .insert([{
                                            assunto: aulaDuplicar.assunto || aulaDuplicar.title,
                                            tipo_atividade: aulaDuplicar.tipo_atividade || 'aula',
                                            laboratorio: aulaDuplicar.laboratorio,
                                            horario_slot: aulaDuplicar.horario_slot,
                                            data_inicio: novaIni,
                                            data_fim: novaFim,
                                            status: 'aprovada',
                                            observacoes: aulaDuplicar.observacoes || null,
                                            materiais: aulaDuplicar.materiais || null,
                                            professor_id: aulaDuplicar.professor_id || null,
                                            professor_nome: aulaDuplicar.professor_nome || null,
                                            proposto_por_uid: userInfo?.uid || null,
                                            proposto_por_nome: userInfo?.name || null,
                                        }])
                                        .select('id')
                                        .single();
                                    if (error) {
                                        conflitos++;
                                    } else if (nova?.id) {
                                        criadas++;
                                        if (Array.isArray(aulaDuplicar.cursos) && aulaDuplicar.cursos.length > 0) {
                                            await supabase.from('aula_cursos').insert(
                                                aulaDuplicar.cursos.map((curso) => ({ aula_id: nova.id, curso }))
                                            );
                                        }
                                    }
                                }
                                setDuplicando(false);
                                setAulaDuplicar(null);
                                if (criadas > 0) {
                                    toast.success(`${criadas} aula(s) duplicada(s)${conflitos > 0 ? ` (${conflitos} conflito(s) ignorado(s))` : ''}!`);
                                    fetchDados();
                                } else {
                                    toast.warning('Nenhuma data pôde ser duplicada (conflito de horário/lab).');
                                }
                            }}
                        >
                            {duplicando ? 'Duplicando...' : 'Confirmar'}
                        </Button>
                    </DialogActions>
                </Dialog>

                <Dialog open={Boolean(aulaReportar)} onClose={() => setAulaReportar(null)} maxWidth="xs" fullWidth>
                    <DialogTitle>Reportar problema nesta aula</DialogTitle>
                    <DialogContent dividers>
                        <Typography variant="body2" color="text.secondary" gutterBottom>
                            {aulaReportar?.title || aulaReportar?.assunto} — {aulaReportar?.laboratorio}
                        </Typography>
                        <TextField
                            autoFocus
                            fullWidth
                            multiline
                            rows={3}
                            label="O que está errado? (horário, laboratório, etc.)"
                            value={reporteComentario}
                            onChange={(e) => setReporteComentario(e.target.value)}
                            inputProps={{ maxLength: 500 }}
                            sx={{ mt: 1 }}
                        />
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setAulaReportar(null)} disabled={enviandoReporte}>Cancelar</Button>
                        <Button
                            variant="contained"
                            color="warning"
                            disabled={enviandoReporte || !reporteComentario.trim()}
                            onClick={async () => {
                                setEnviandoReporte(true);
                                const { error } = await supabase.from('reportes_aula').insert([{
                                    aula_id: aulaReportar.id,
                                    tipo: 'horario_ou_lab',
                                    comentario: reporteComentario.trim(),
                                }]);
                                setEnviandoReporte(false);
                                if (error) {
                                    toast.error('Não foi possível enviar o reporte.');
                                    return;
                                }
                                toast.success('Reporte enviado à coordenação!');
                                setAulaReportar(null);
                            }}
                        >
                            {enviandoReporte ? 'Enviando...' : 'Enviar reporte'}
                        </Button>
                    </DialogActions>
                </Dialog>

                <QuickBookDialog
                    open={Boolean(quickBookData)}
                    onClose={() => setQuickBookData(null)}
                    initialData={quickBookData}
                    userInfo={userInfo}
                    onSuccess={fetchDados}
                    onOpenFullForm={(dataStr) => {
                        setAulaParaAcao({ dataInicio: dayjs(dataStr) });
                        setIsAddModalOpen(true);
                    }}
                />

                <RaioXDiaDrawer
                    open={Boolean(raioXDia)}
                    onClose={() => setRaioXDia(null)}
                    dia={raioXDia}
                    aulas={aulasFiltradas}
                    eventos={eventosFiltrados}
                    podeAgendar={userInfo?.role === 'coordenador' || userInfo?.role === 'tecnico'}
                    onQuickBook={(dados) => setQuickBookData(dados)}
                />

                <Snackbar open={feedback.open} autoHideDuration={4000} onClose={() => setFeedback({...feedback, open: false})}><Alert severity={feedback.severity}>{feedback.message}</Alert></Snackbar>
            </Container>
        </LocalizationProvider>
    );
}

export default CalendarioCronograma;