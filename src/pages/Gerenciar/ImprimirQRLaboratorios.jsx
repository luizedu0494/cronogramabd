import React, { useEffect, useMemo, useState } from 'react';
import {
  Container,
  Paper,
  Typography,
  Stack,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  OutlinedInput,
  Box,
  Grid,
  CircularProgress,
  FormControlLabel,
  Checkbox,
} from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import TvIcon from '@mui/icons-material/Tv';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import { supabase } from '../../supabaseConfig';
import { useLaboratorios } from '../../hooks/useLaboratorios';
import cesmacLogo from '../../assets/images/cesmac-logo.png';

const DESTINOS = {
  disponibilidade: {
    label: 'Consulta de Disponibilidade (/consulta-disponibilidade)',
    hint: 'Aponte a câmera para ver os horários livres',
    buildUrl: (origin, lab) =>
      `${origin}/#/consulta-disponibilidade?lab=${encodeURIComponent(lab.name)}`,
  },
  painel: {
    label: 'Painel da Porta (/painel/lab/:id)',
    hint: 'Aponte a câmera para ver a aula atual e próximas do dia',
    buildUrl: (origin, lab) =>
      `${origin}/#/painel/lab/${encodeURIComponent(lab.slug || lab.name)}`,
  },
  calendario: {
    label: 'Calendário Filtrado (/calendario)',
    hint: 'Aponte a câmera para ver o cronograma semanal deste laboratório',
    buildUrl: (origin, lab) =>
      `${origin}/#/calendario?lab=${encodeURIComponent(lab.name)}`,
  },
};

export default function ImprimirQRLaboratorios() {
  const { todos: labs, tipos, isLoading } = useLaboratorios();
  const [destino, setDestino] = useState('disponibilidade');
  const [tipoFiltro, setTipoFiltro] = useState('');
  const [incluirQrSetor, setIncluirQrSetor] = useState(true);
  const [qrs, setQrs] = useState({});
  const [qrSetorUrl, setQrSetorUrl] = useState('');
  const [tvsOnline, setTvsOnline] = useState([]);

  useEffect(() => {
    const carregarHeartbeats = async () => {
      try {
        const { data } = await supabase
          .from('painel_heartbeat')
          .select('id, rotulo, visto_em')
          .order('visto_em', { ascending: false })
          .limit(20);
        setTvsOnline(data || []);
      } catch {
        // Ignora se tabela ainda não existir
      }
    };
    carregarHeartbeats();
    const t = setInterval(carregarHeartbeats, 30_000);
    return () => clearInterval(t);
  }, []);

  const recarregarTvsRemoto = async () => {
    try {
      const ch = supabase.channel('painel_cmd');
      await ch.subscribe();
      await ch.send({ type: 'broadcast', event: 'recarregar', payload: {} });
      toast.success('Sinal de recarga enviado para todas as TVs conectadas.');
      setTimeout(() => supabase.removeChannel(ch), 1000);
    } catch {
      toast.error('Não foi possível enviar o sinal de recarga.');
    }
  };

  const labsAtivos = useMemo(
    () =>
      (labs || []).filter(
        (l) => l.ativo !== false && (!tipoFiltro || (l.tipo || '').toLowerCase() === tipoFiltro.toLowerCase())
      ),
    [labs, tipoFiltro]
  );

  const origin = window.location.origin;
  const corredorUrl = tipoFiltro
    ? `${origin}/#/painel?tipo=${encodeURIComponent(tipoFiltro)}`
    : `${origin}/#/painel`;
  const corredorHash = tipoFiltro
    ? `#/painel?tipo=${encodeURIComponent(tipoFiltro)}`
    : '#/painel';

  useEffect(() => {
    let cancelado = false;
    QRCode.toDataURL(corredorUrl, { width: 320, margin: 2 })
      .then((url) => {
        if (!cancelado) setQrSetorUrl(url);
      })
      .catch(() => {
        if (!cancelado) setQrSetorUrl('');
      });
    return () => {
      cancelado = true;
    };
  }, [corredorUrl]);

  useEffect(() => {
    let cancelado = false;
    const origin = window.location.origin;
    const cfg = DESTINOS[destino] || DESTINOS.disponibilidade;

    Promise.all(
      labsAtivos.map(async (lab) => {
        const url = cfg.buildUrl(origin, lab);
        try {
          const dataUrl = await QRCode.toDataURL(url, { width: 320, margin: 2 });
          return [lab.name, { dataUrl, url }];
        } catch {
          return [lab.name, { dataUrl: '', url }];
        }
      })
    ).then((entries) => {
      if (!cancelado) {
        setQrs(Object.fromEntries(entries));
      }
    });

    return () => {
      cancelado = true;
    };
  }, [labsAtivos, destino]);

  const cfg = DESTINOS[destino] || DESTINOS.disponibilidade;

  const copiarLink = (url, label) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    toast.success(`Link de "${label}" copiado!`);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Paper
        elevation={2}
        className="no-print"
        sx={{
          p: 3,
          mb: 3,
          borderRadius: 3,
          '@media print': { display: 'none !important' },
        }}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          <Box>
            <Typography variant="h5" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <QrCode2Icon color="primary" /> Central de QR Codes & Painéis de TV
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Copie os links prontos para TVs/tablets ou imprima os QR Codes (1 folha A4 por laboratório ativo).
            </Typography>
          </Box>

          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              gap: 2,
              alignItems: { xs: 'stretch', md: 'center' },
            }}
          >
            <FormControl size="small" sx={{ minWidth: { md: 220 }, flex: { md: '0 1 240px' } }}>
              <InputLabel shrink>Setor / Tipo</InputLabel>
              <Select
                value={tipoFiltro}
                onChange={(e) => setTipoFiltro(e.target.value)}
                displayEmpty
                input={<OutlinedInput notched label="Setor / Tipo" />}
              >
                <MenuItem value="">Todos os setores</MenuItem>
                {(tipos || []).map((t) => (
                  <MenuItem key={t.id || t.name} value={t.name}>
                    {t.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: { md: 280 }, flex: { md: '1 1 320px' } }}>
              <InputLabel shrink>Destino do QR Code</InputLabel>
              <Select
                value={destino}
                onChange={(e) => setDestino(e.target.value)}
                input={<OutlinedInput notched label="Destino do QR Code" />}
              >
                {Object.entries(DESTINOS).map(([key, item]) => (
                  <MenuItem key={key} value={key}>
                    {item.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Button
              variant="contained"
              startIcon={<PrintIcon />}
              onClick={() => window.print()}
              disabled={isLoading || labsAtivos.length === 0}
              sx={{ flexShrink: 0, height: 40, px: 2.5 }}
            >
              Imprimir todos ({labsAtivos.length + (incluirQrSetor ? 1 : 0)})
            </Button>
          </Box>
        </Box>

        <Box
          sx={{
            mt: 2.5,
            pt: 2,
            borderTop: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'stretch', sm: 'center' },
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <TvIcon color="primary" />
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>
                {tipoFiltro ? `Painel TV do Setor: ${tipoFiltro}` : 'Painel Geral do Corredor (TV)'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {tipoFiltro
                  ? `Alterna apenas entre os laboratórios de ${tipoFiltro} a cada 15s: ${corredorUrl}`
                  : `Alterna entre todos os laboratórios a cada 15s e exibe avisos ativos: ${corredorUrl}`}
              </Typography>
            </Box>
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 1.5,
              alignItems: 'center',
              justifyContent: { xs: 'flex-start', md: 'flex-end' },
              flexShrink: 0,
            }}
          >
            <FormControlLabel
              sx={{ mr: 0.5 }}
              control={
                <Checkbox
                  size="small"
                  checked={incluirQrSetor}
                  onChange={(e) => setIncluirQrSetor(e.target.checked)}
                />
              }
              label={<Typography variant="caption">Incluir folha A4 do Setor/Entrada</Typography>}
            />
            <Button
              size="small"
              variant="outlined"
              startIcon={<ContentCopyIcon />}
              onClick={() => copiarLink(corredorUrl, tipoFiltro ? `Painel ${tipoFiltro}` : 'Painel do Corredor')}
            >
              Copiar Link
            </Button>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              component="a"
              href={corredorHash}
              target="_blank"
              rel="noopener noreferrer"
              startIcon={<OpenInNewIcon />}
            >
              Abrir Painel TV
            </Button>
            <Button
              size="small"
              variant="outlined"
              color="warning"
              startIcon={<RefreshIcon />}
              onClick={recarregarTvsRemoto}
            >
              Recarregar TVs
            </Button>
          </Box>
        </Box>

        {tvsOnline.length > 0 && (
          <Box sx={{ mt: 1.5, display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>
              TVs online:
            </Typography>
            {tvsOnline.map((tv) => {
              const seg = Math.max(0, dayjs().diff(dayjs(tv.visto_em), 'second'));
              const recente = seg <= 120;
              const tempo = seg < 60 ? `${seg}s` : `${Math.floor(seg / 60)} min`;
              return (
                <Typography
                  key={tv.id}
                  variant="caption"
                  sx={{
                    px: 1,
                    py: 0.25,
                    borderRadius: 1,
                    border: '1px solid',
                    borderColor: recente ? 'success.main' : 'warning.main',
                    color: recente ? 'success.main' : 'warning.main',
                  }}
                >
                  {tv.rotulo} · há {tempo} {recente ? '✅' : '⚠️'}
                </Typography>
              );
            })}
          </Box>
        )}
      </Paper>

      {isLoading ? (
        <Box display="flex" justifyContent="center" py={6}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={3} sx={{ '@media print': { display: 'block' } }}>
          {incluirQrSetor && (
            <Grid
              item
              xs={12}
              md={6}
              sx={{
                '@media print': {
                  width: '100% !important',
                  maxWidth: '100% !important',
                  breakAfter: 'page',
                  pageBreakAfter: 'always',
                  py: 4,
                },
              }}
            >
              <Paper
                variant="outlined"
                sx={{
                  p: 4,
                  borderRadius: 3,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  bgcolor: '#ffffff',
                  color: '#111827',
                  borderColor: '#1E7EC8',
                  '@media print': {
                    border: '2px solid #1E7EC8',
                    boxShadow: 'none',
                    minHeight: '85vh',
                    justifyContent: 'center',
                  },
                }}
              >
                <img src={cesmacLogo} alt="CESMAC" style={{ height: 48, objectFit: 'contain' }} />
                <Typography variant="h3" fontWeight={800} sx={{ color: '#0B132B', mt: 1 }}>
                  {tipoFiltro ? `Entrada — ${tipoFiltro}` : 'Entrada — Laboratórios'}
                </Typography>
                <Typography variant="subtitle1" sx={{ color: '#4B5563', fontWeight: 600 }}>
                  {tipoFiltro
                    ? `Painel geral dos laboratórios de ${tipoFiltro}`
                    : 'Painel geral de todos os laboratórios'}
                </Typography>
                {qrSetorUrl ? (
                  <Box sx={{ p: 2, border: '1px solid #E5E7EB', borderRadius: 3, bgcolor: '#ffffff' }}>
                    <img
                      src={qrSetorUrl}
                      alt={`QR Code Setor ${tipoFiltro || 'Geral'}`}
                      style={{ width: 260, height: 260, display: 'block' }}
                    />
                  </Box>
                ) : (
                  <CircularProgress size={32} />
                )}
                <Typography variant="h6" fontWeight={700} sx={{ color: '#1E7EC8', maxWidth: 440 }}>
                  Aponte a câmera para ver em tempo real a ocupação dos laboratórios deste setor
                </Typography>
                <Typography variant="caption" sx={{ color: '#6B7280', wordBreak: 'break-all' }}>
                  {corredorUrl}
                </Typography>
              </Paper>
            </Grid>
          )}
          {labsAtivos.map((lab) => {
            const item = qrs[lab.name];
            return (
              <Grid
                item
                xs={12}
                md={6}
                key={lab.dbId || lab.name}
                sx={{
                  '@media print': {
                    width: '100% !important',
                    maxWidth: '100% !important',
                    breakAfter: 'page',
                    pageBreakAfter: 'always',
                    py: 4,
                  },
                }}
              >
                <Paper
                  variant="outlined"
                  sx={{
                    p: 4,
                    borderRadius: 3,
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 2,
                    bgcolor: '#ffffff',
                    color: '#111827',
                    borderColor: '#d1d5db',
                    '@media print': {
                      border: '2px solid #1E7EC8',
                      boxShadow: 'none',
                      minHeight: '85vh',
                      justifyContent: 'center',
                    },
                  }}
                >
                  <img src={cesmacLogo} alt="CESMAC" style={{ height: 48, objectFit: 'contain' }} />
                  <Typography variant="h3" fontWeight={800} sx={{ color: '#0B132B', mt: 1 }}>
                    {lab.name}
                  </Typography>
                  {lab.tipo && (
                    <Typography variant="subtitle1" sx={{ color: '#4B5563', fontWeight: 600 }}>
                      {lab.tipo}
                    </Typography>
                  )}

                  {item?.dataUrl ? (
                    <Box sx={{ p: 2, border: '1px solid #E5E7EB', borderRadius: 3, bgcolor: '#ffffff' }}>
                      <img
                        src={item.dataUrl}
                        alt={`QR Code ${lab.name}`}
                        style={{ width: 260, height: 260, display: 'block' }}
                      />
                    </Box>
                  ) : (
                    <CircularProgress size={32} />
                  )}

                  <Typography variant="h6" fontWeight={700} sx={{ color: '#1E7EC8', maxWidth: 420 }}>
                    {cfg.hint}
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#6B7280', wordBreak: 'break-all' }}>
                    {item?.url}
                  </Typography>
                  <Stack
                    direction="row"
                    spacing={1}
                    className="no-print"
                    sx={{ mt: 1, '@media print': { display: 'none !important' } }}
                  >
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<ContentCopyIcon />}
                      onClick={() =>
                        copiarLink(
                          `${origin}/#/painel/lab/${encodeURIComponent(lab.slug || lab.name)}`,
                          `Painel ${lab.name}`
                        )
                      }
                    >
                      Copiar Link TV
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      component="a"
                      href={`#/painel/lab/${encodeURIComponent(lab.slug || lab.name)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      startIcon={<OpenInNewIcon />}
                    >
                      Abrir Painel
                    </Button>
                  </Stack>
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      )}
    </Container>
  );
}
