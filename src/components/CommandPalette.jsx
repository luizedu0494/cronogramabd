import React, { useState, useEffect, useMemo } from 'react';
import {
  Dialog, DialogContent, TextField, List, ListItem, ListItemButton,
  ListItemIcon, ListItemText, Typography, Box, InputAdornment, Chip
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ScienceIcon from '@mui/icons-material/Science';
import EventNoteIcon from '@mui/icons-material/EventNote';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import { useNavigate } from 'react-router-dom';
import { useLaboratorios } from '../hooks/useLaboratorios';

export default function CommandPalette({ role = 'visualizador' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [ativo, setAtivo] = useState(0);
  const navigate = useNavigate();
  const { ativos: labsAtivos } = useLaboratorios();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const alvo = e.target;
        const digitando =
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo?.tagName) ||
          alvo?.isContentEditable;
        if (digitando) return;

        const buscaLocal = Array.from(
          document.querySelectorAll(
            'input[type="search"], input[placeholder*="Buscar" i], input[placeholder*="Filtrar" i], input[placeholder*="Pesquisar" i]'
          )
        ).find((el) => el.offsetParent !== null && !el.disabled);

        e.preventDefault();
        if (buscaLocal) {
          buscaLocal.focus();
          buscaLocal.select?.();
        } else {
          setOpen(true);
        }
      }
    };
    const handleOpenEvent = () => setOpen(true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('cronolab:open-command-palette', handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('cronolab:open-command-palette', handleOpenEvent);
    };
  }, []);

  const todosItens = useMemo(() => {
    const ehEquipe = role === 'tecnico' || role === 'coordenador';
    const ehCoord = role === 'coordenador';

    const paginas = [
      { title: 'Calendário do Cronograma', path: '/calendario', icon: <CalendarMonthIcon color="primary" /> },
      { title: 'Consulta de Disponibilidade', path: '/consulta-disponibilidade', icon: <ScienceIcon color="secondary" /> },
      ...(ehEquipe ? [
        { title: 'Propor Nova Aula', path: '/propor-aula', icon: <AddCircleOutlineIcon color="success" /> },
        { title: 'Propor Evento / Manutenção', path: '/propor-evento', icon: <EventNoteIcon color="action" /> },
      ] : []),
      ...(ehCoord ? [
        { title: 'Gerenciar Aprovações', path: '/gerenciar-aprovacoes', icon: <EventNoteIcon color="warning" /> },
        { title: 'Gerenciar Eventos / Manutenção', path: '/gerenciar-eventos-avancado', icon: <EventNoteIcon color="action" /> },
      ] : []),
      { title: 'Ajuda & FAQ', path: '/ajuda', icon: <HelpOutlineIcon color="info" /> },
    ];

    const laboratorios = (labsAtivos || []).map((lab) => ({
      title: `Laboratório: ${lab.name}`,
      path: `/consulta-disponibilidade?lab=${encodeURIComponent(lab.name)}`,
      icon: <ScienceIcon color="primary" />,
      tipo: lab.tipo,
    }));

    return [...paginas, ...laboratorios];
  }, [role, labsAtivos]);

  const itensFiltrados = useMemo(() => {
    if (!query.trim()) return todosItens.slice(0, 8);
    const q = query.toLowerCase();
    return todosItens.filter((item) => item.title.toLowerCase().includes(q));
  }, [query, todosItens]);

  useEffect(() => {
    setAtivo(0);
  }, [query, open]);

  const handleSelect = (path) => {
    setOpen(false);
    setQuery('');
    navigate(path);
  };

  const handleInputKeyDown = (e) => {
    if (itensFiltrados.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAtivo((i) => Math.min(i + 1, itensFiltrados.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAtivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && itensFiltrados[ativo]) {
      e.preventDefault();
      handleSelect(itensFiltrados[ativo].path);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      fullWidth
      maxWidth="sm"
      PaperProps={{
        sx: {
          borderRadius: 3,
          p: 1,
          top: -100,
          boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)'
        }
      }}
    >
      <DialogContent sx={{ p: 1 }}>
        <Box display="flex" alignItems="center" justifyContent="space-between" mb={1} px={1}>
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            Comandos & Navegação Rápida
          </Typography>
          <Chip label="↑↓ Enter • ESC" size="small" variant="outlined" sx={{ fontSize: '0.7rem' }} />
        </Box>
        <TextField
          autoFocus
          fullWidth
          variant="outlined"
          size="small"
          placeholder="Digite para buscar página ou laboratório... (⌘K / Ctrl+K)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleInputKeyDown}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon color="primary" />
              </InputAdornment>
            )
          }}
          sx={{ mb: 1 }}
        />
        <List sx={{ maxHeight: 320, overflowY: 'auto' }}>
          {itensFiltrados.length === 0 ? (
            <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 3 }}>
              Nenhum comando ou laboratório encontrado.
            </Typography>
          ) : (
            itensFiltrados.map((item, idx) => (
              <ListItem key={item.path + idx} disablePadding>
                <ListItemButton
                  selected={idx === ativo}
                  onClick={() => handleSelect(item.path)}
                  sx={{ borderRadius: 1.5, mb: 0.5 }}
                >
                  <ListItemIcon sx={{ minWidth: 36 }}>{item.icon}</ListItemIcon>
                  <ListItemText
                    primary={item.title}
                    secondary={item.tipo ? `Tipo: ${item.tipo}` : null}
                    primaryTypographyProps={{ variant: 'body2', fontWeight: 500 }}
                  />
                </ListItemButton>
              </ListItem>
            ))
          )}
        </List>
      </DialogContent>
    </Dialog>
  );
}
