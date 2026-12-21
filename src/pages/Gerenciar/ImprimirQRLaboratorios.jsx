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
import QRCode from 'qrcode';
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
              <QrCode2Icon color="primary" /> Imprimir QR Codes dos Laboratórios
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Uma folha A4 por laboratório ativo. Escolha o destino do QR Code e clique em imprimir.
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
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      )}
    </Container>
  );
}
