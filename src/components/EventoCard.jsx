import React, { useState } from 'react';
import {
    Paper, Box, Typography, Collapse, Divider, Tooltip, IconButton, Menu, MenuItem, Chip,
    ButtonBase, Checkbox, ListItemIcon, ListItemText, SwipeableDrawer, Button, useMediaQuery, useTheme
} from '@mui/material';
import { MoreVert as MoreVertIcon, Edit as EditIcon, Delete as DeleteIcon, Close as CloseIcon, Share as ShareIcon } from '@mui/icons-material';
import dayjs from 'dayjs';
import { useLaboratorios } from '../hooks/useLaboratorios';
import { compartilharEventoWhatsApp } from '../utils/compartilharWhatsApp';

const EVENT_COLORS = {
    'Manutenção': '#f44336',
    'Feriado': '#ff9800',
    'Evento': '#1E7EC8', // Azul CESMAC institucional
    'Giro': '#9c27b0',
    'Outro': '#607d8b',
    'default': '#757575'
};

const EventoCard = ({ evento, onEdit, onDelete, isCoordenador, isSelectionMode, isSelected, onToggleSelect }) => {
    const [expanded, setExpanded] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [anchorEl, setAnchorEl] = useState(null);
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'));
    const { porNome: labsPorNome } = useLaboratorios();
    const openMenu = Boolean(anchorEl);

    const labsList = (evento.laboratorios && evento.laboratorios.length > 0)
        ? evento.laboratorios
        : (evento.laboratorio ? [evento.laboratorio] : []);
    const labObj = evento.laboratorio && labsPorNome ? labsPorNome.get(String(evento.laboratorio).trim().toLowerCase()) : null;
    const labSigla = labsList.length > 1
        ? labsList.map((ln) => labsPorNome?.get(String(ln).trim().toLowerCase())?.sigla || ln.slice(0, 8)).join(' + ')
        : (labObj?.sigla || (evento.laboratorio ? evento.laboratorio.slice(0, 10) : ''));
    const labDesativado = labObj && labObj.ativo === false;

    const handleMenuClick = (event) => {
        event.stopPropagation();
        setAnchorEl(event.currentTarget);
    };
    const handleMenuClose = () => {
        setAnchorEl(null);
    };

    const handleEditClick = () => {
        onEdit(evento);
        handleMenuClose();
    };

    const handleDeleteClick = () => {
        onDelete(evento);
        handleMenuClose();
    };

    const color = EVENT_COLORS[evento.tipo] || EVENT_COLORS.default;

    // Função para formatar a data com segurança
    const formatTime = (date) => {
        if (!date) return '--:--';
        const d = dayjs(date.toDate ? date.toDate() : date);
        return d.isValid() ? d.format('HH:mm') : '--:--';
    };

    const handleCardClick = () => {
        if (isSelectionMode && onToggleSelect) {
            onToggleSelect(evento.id);
            return;
        }
        if (isMobile) setDrawerOpen(true);
        else setExpanded(!expanded);
    };

    const horarioCompleto = `${formatTime(evento.dataInicio || evento.start)} - ${formatTime(evento.dataFim || evento.end)}`;
    const horarioInicial = formatTime(evento.dataInicio || evento.start);

    return (
        <>
        <Paper 
            elevation={expanded ? 6 : 2} 
            sx={{ 
                width: '100%', 
                mb: 1, 
                position: 'relative',
                borderLeft: `4px solid ${color}`,
                transition: 'box-shadow 0.2s ease-in-out, transform 0.15s ease-in-out',
                bgcolor: isSelected ? 'action.selected' : 'background.paper',
                border: isSelected ? (theme) => `1px solid ${theme.palette.primary.main}` : undefined
            }}
        >
            {isSelectionMode && (
                <Box sx={{ position: 'absolute', top: 4, left: 4, zIndex: 2 }}>
                    <Checkbox size="small" checked={isSelected} onChange={() => onToggleSelect(evento.id)} onClick={(e) => e.stopPropagation()} />
                </Box>
            )}
            {isCoordenador && !isSelectionMode && (
                <>
                    <Tooltip title="Mais Opções">
                        <IconButton size="small" onClick={handleMenuClick} sx={{ position: 'absolute', top: 4, right: 4, zIndex: 2 }}>
                            <MoreVertIcon fontSize="small" />
                        </IconButton>
                    </Tooltip>
                    <Menu 
                        anchorEl={anchorEl} 
                        open={openMenu} 
                        onClose={handleMenuClose}
                        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                    >
                        <MenuItem onClick={handleEditClick}>
                            <ListItemIcon><EditIcon fontSize="small" /></ListItemIcon>
                            <ListItemText primary="Editar" />
                        </MenuItem>
                        <MenuItem onClick={() => { compartilharEventoWhatsApp(evento); handleMenuClose(); }}>
                            <ListItemIcon><ShareIcon fontSize="small" /></ListItemIcon>
                            <ListItemText primary="Compartilhar no WhatsApp" />
                        </MenuItem>
                        <MenuItem onClick={handleDeleteClick} sx={{ color: 'error.main' }}>
                            <ListItemIcon><DeleteIcon fontSize="small" sx={{ color: 'error.main' }} /></ListItemIcon>
                            <ListItemText primary="Excluir" />
                        </MenuItem>
                    </Menu>
                </>
            )}
            <ButtonBase 
                onClick={handleCardClick} 
                sx={{ 
                    p: 1.5, 
                    pl: isSelectionMode ? 5 : 1.5,
                    width: '100%', 
                    display: 'block', 
                    textAlign: 'left', 
                    borderRadius: 1 
                }}
            >
                {isMobile ? (
                    <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5, mb: 0.3, pr: isCoordenador ? 3 : 0 }}>
                            <Typography variant="caption" fontWeight={700} color="text.secondary">
                                {horarioInicial}{labSigla ? ` · ${labSigla}` : ''}
                            </Typography>
                            <Chip label={evento.tipo} size="small" sx={{ fontSize: '0.65rem', height: 18, bgcolor: color, color: 'white', fontWeight: 600 }} />
                        </Box>
                        <Typography variant="subtitle2" fontWeight="bold" noWrap>{evento.titulo}</Typography>
                    </Box>
                ) : (
                    <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.5 }}>
                            <Chip label={evento.tipo} size="small" sx={{ fontSize: '0.7rem', height: 20, bgcolor: color, color: 'white', fontWeight: 600 }} />
                        </Box>
                        <Typography
                            variant="subtitle2"
                            fontWeight="bold"
                            sx={{
                                pr: '30px',
                                lineHeight: 1.2,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                            }}
                        >
                            {evento.titulo}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>
                            {horarioCompleto}
                        </Typography>
                        {labsList.length > 0 && (
                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 0.3 }}>
                                {labsList.map((labNomeItem) => {
                                    const infoItem = labsPorNome ? labsPorNome.get(String(labNomeItem).trim().toLowerCase()) : null;
                                    const desativadoItem = infoItem && infoItem.ativo === false;
                                    return (
                                        <Chip
                                            key={labNomeItem}
                                            label={desativadoItem ? `${labNomeItem} (Desativado)` : labNomeItem}
                                            size="small"
                                            variant="outlined"
                                            color={desativadoItem ? 'default' : 'primary'}
                                            sx={{ fontSize: '0.68rem', height: 20 }}
                                        />
                                    );
                                })}
                            </Box>
                        )}
                        {evento.descricao && (
                            <Tooltip title={evento.descricao}>
                                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                                    {evento.descricao}
                                </Typography>
                            </Tooltip>
                        )}
                    </Box>
                )}
                {!isMobile && (
                    <Collapse in={expanded && !isSelectionMode} timeout="auto" unmountOnExit>
                        {(evento.descricao || evento.criado_por_nome) && (
                            <>
                                <Divider sx={{ my: 1 }} />
                                <Box sx={{ mt: 0.5 }}>
                                    {evento.criado_por_nome && (
                                        <Typography variant="body2" color="text.secondary"><strong>Criado por:</strong> {evento.criado_por_nome}</Typography>
                                    )}
                                    {evento.descricao && (
                                        <Typography variant="body2" sx={{ mt: 0.3 }}><strong>Descrição:</strong> {evento.descricao}</Typography>
                                    )}
                                </Box>
                            </>
                        )}
                    </Collapse>
                )}
            </ButtonBase>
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
            <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1.5, pb: 1 }}>
                <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider' }} />
            </Box>
            <Box sx={{ px: 2, mb: 2 }}>
                <Box sx={{ p: 1.5, borderRadius: 2, borderLeft: `5px solid ${color}`, bgcolor: `${color}18` }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <Box sx={{ flex: 1, pr: 1 }}>
                            <Chip label={evento.tipo} size="small" sx={{ mb: 0.5, bgcolor: color, color: 'white', fontWeight: 'bold', fontSize: '0.65rem' }} />
                            <Typography variant="h6" fontWeight="bold">{evento.titulo}</Typography>
                        </Box>
                        <IconButton size="small" onClick={() => setDrawerOpen(false)}>
                            <CloseIcon fontSize="small" />
                        </IconButton>
                    </Box>
                </Box>
            </Box>
            <Box sx={{ px: 2, display: 'flex', flexDirection: 'column', gap: 1.2 }}>
                <Typography variant="body2"><strong>Horário:</strong> {horarioCompleto}</Typography>
                {evento.laboratorio && <Typography variant="body2"><strong>Laboratório:</strong> {evento.laboratorio}</Typography>}
                {evento.criado_por_nome && <Typography variant="body2" color="text.secondary"><strong>Criado por:</strong> {evento.criado_por_nome}</Typography>}
                {evento.descricao && <Typography variant="body2"><strong>Descrição:</strong> {evento.descricao}</Typography>}
                <Button fullWidth variant="outlined" startIcon={<ShareIcon />} onClick={() => compartilharEventoWhatsApp(evento)}>
                    Compartilhar no WhatsApp
                </Button>
                {isCoordenador && (
                    <>
                        <Divider sx={{ my: 0.5 }} />
                        <Box sx={{ display: 'flex', gap: 1 }}>
                            <Button fullWidth variant="outlined" startIcon={<EditIcon />} onClick={() => { setDrawerOpen(false); onEdit(evento); }}>
                                Editar
                            </Button>
                            <Button fullWidth variant="outlined" color="error" startIcon={<DeleteIcon />} onClick={() => { setDrawerOpen(false); onDelete(evento); }}>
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

export default EventoCard;
