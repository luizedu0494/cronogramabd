import React, { useEffect, useState, useCallback } from 'react';
import { Container, Paper, Typography, Stack, Chip, Button, Divider, Box } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { supabase } from '../supabaseConfig';

export default function StatusSistema() {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [dbStatus, setDbStatus] = useState({ ok: null, latenciaMs: null, erro: null });
  const [swStatus, setSwStatus] = useState('Verificando...');
  const [ultimaChecagem, setUltimaChecagem] = useState('');

  const checar = useCallback(async () => {
    setOnline(navigator.onLine);
    const t0 = performance.now();
    try {
      const { error } = await supabase.from('laboratorios').select('id', { count: 'exact', head: true });
      const ms = Math.round(performance.now() - t0);
      setDbStatus({ ok: !error, latenciaMs: ms, erro: error?.message || null });
    } catch (err) {
      setDbStatus({ ok: false, latenciaMs: null, erro: err?.message || 'Falha de rede' });
    }

    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) setSwStatus('Não registrado');
        else if (reg.active) setSwStatus('Ativo');
        else if (reg.installing) setSwStatus('Instalando...');
        else if (reg.waiting) setSwStatus('Aguardando atualização');
        else setSwStatus('Registrado');
      } catch {
        setSwStatus('Indisponível');
      }
    } else {
      setSwStatus('Não suportado');
    }

    setUltimaChecagem(new Date().toLocaleTimeString('pt-BR'));
  }, []);

  useEffect(() => {
    checar();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [checar]);

  return (
    <Container maxWidth="sm" sx={{ py: 4 }}>
      <Paper elevation={3} sx={{ p: 3, borderRadius: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
          <Typography variant="h5" fontWeight={700}>
            Status do CronoLab
          </Typography>
          <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={checar}>
            Verificar
          </Button>
        </Stack>

        <Stack spacing={1.5} divider={<Divider />}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="body2">Rede do Navegador</Typography>
            <Chip size="small" color={online ? 'success' : 'error'} label={online ? 'Online' : 'Offline'} />
          </Box>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="body2">Banco de Dados (Supabase)</Typography>
            <Chip
              size="small"
              color={dbStatus.ok === null ? 'default' : dbStatus.ok ? 'success' : 'error'}
              label={
                dbStatus.ok === null
                  ? 'Verificando...'
                  : dbStatus.ok
                    ? `Conectado (${dbStatus.latenciaMs} ms)`
                    : `Erro: ${dbStatus.erro}`
              }
            />
          </Box>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="body2">Service Worker (PWA)</Typography>
            <Chip size="small" variant="outlined" label={swStatus} />
          </Box>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="body2">Última checagem</Typography>
            <Typography variant="caption" color="text.secondary">{ultimaChecagem || '—'}</Typography>
          </Box>
        </Stack>
      </Paper>
    </Container>
  );
}
