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
} from '@mui/material';
import PrintIcon from '@mui/icons-material/Print';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import TvIcon from '@mui/icons-material/Tv';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import QRCode from 'qrcode';
import { toast } from 'sonner';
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
  const { todos: labs, isLoading } = useLaboratorios();
  const [destino, setDestino] = useState('disponibilidade');
  const [qrs, setQrs] = useState({});

  const labsAtivos = useMemo(
    () => (labs || []).filter((l) => l.ativo !== false),
    [labs]
  );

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
  const origin = window.location.origin;
  const corredorUrl = `${origin}/#/painel`;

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
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'center' }}
          spacing={2}
        >
          <Box>
            <Typography variant="h5" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <QrCode2Icon color="primary" /> Central de QR Codes & Painéis de TV
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Copie os links prontos para TVs/tablets ou imprima os QR Codes (1 folha A4 por laboratório ativo).
            </Typography>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
            <FormControl size="small" sx={{ minWidth: 260 }}>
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
            >
              Imprimir todos ({labsAtivos.length})
            </Button>
          </Stack>
        </Stack>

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
                Painel Geral do Corredor (TV)
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Alterna entre todos os laboratórios a cada 15s e exibe avisos ativos: {corredorUrl}
              </Typography>
            </Box>
          </Box>
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<ContentCopyIcon />}
              onClick={() => copiarLink(corredorUrl, 'Painel do Corredor')}
            >
              Copiar Link
            </Button>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              component="a"
              href="#/painel"
              target="_blank"
              rel="noopener noreferrer"
              startIcon={<OpenInNewIcon />}
            >
              Abrir Painel TV
            </Button>
          </Stack>
        </Box>
      </Paper>

      {isLoading ? (
        <Box display="flex" justifyContent="center" py={6}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={3} sx={{ '@media print': { display: 'block' } }}>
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
