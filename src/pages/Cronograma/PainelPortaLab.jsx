import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Box, Typography, Paper, Chip, Stack, CircularProgress, Divider, IconButton, Tooltip } from '@mui/material';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import QRCode from 'qrcode';
import { supabase } from '../../supabaseConfig';
import { useLaboratorios } from '../../hooks/useLaboratorios';
import cesmacLogo from '../../assets/images/cesmac-logo.png';

dayjs.locale('pt-br');

export default function PainelPortaLab() {
  const { labId } = useParams();
  const [searchParams] = useSearchParams();
  const tipoFiltroUrl = (searchParams.get('tipo') || '').trim();
  const labsFiltroUrl = (searchParams.get('labs') || '').trim();
  const isCorredor = !labId;
  const { todos: todosLabs } = useLaboratorios();
  const labsAtivos = useMemo(() => {
    let lista = (todosLabs || []).filter((l) => l.ativo !== false);
    if (isCorredor && tipoFiltroUrl) {
      const tiposAlvo = tipoFiltroUrl.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (tiposAlvo.length > 0) {
        lista = lista.filter((l) => tiposAlvo.includes((l.tipo || '').toLowerCase()));
      }
    }
    if (isCorredor && labsFiltroUrl) {
      const labsAlvo = labsFiltroUrl.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (labsAlvo.length > 0) {
        lista = lista.filter(
          (l) => labsAlvo.includes((l.name || '').toLowerCase()) || labsAlvo.includes((l.slug || '').toLowerCase())
        );
      }
    }
    return lista;
  }, [todosLabs, isCorredor, tipoFiltroUrl, labsFiltroUrl]);
  const [corredorIdx, setCorredorIdx] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [avisoCorredor, setAvisoCorredor] = useState(null);
  const [agora, setAgora] = useState(() => dayjs());
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState(() => dayjs());
  const [falhaAtualizacao, setFalhaAtualizacao] = useState(false);
  const [aulasBrutas, setAulasBrutas] = useState([]);
  const [eventosBrutos, setEventosBrutos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const debounceRef = useRef(null);
  const labsAtivosRef = useRef(labsAtivos);
  labsAtivosRef.current = labsAtivos;

  const labsExibicao = useMemo(() => {
    if (!isCorredor) return labsAtivos;
    const comMovimento = labsAtivos.filter(
      (l) =>
        aulasBrutas.some((a) => a.laboratorio === l.name) ||
        eventosBrutos.some((ev) => ev.laboratorio === l.name)
    );
    return comMovimento.length > 0 ? comMovimento : labsAtivos;
  }, [isCorredor, labsAtivos, aulasBrutas, eventosBrutos]);

  const labInfo = useMemo(() => {
    if (isCorredor) return labsExibicao[corredorIdx % Math.max(labsExibicao.length, 1)] || null;
    const alvo = decodeURIComponent(labId || '').toLowerCase();
    return (todosLabs || []).find(
      (l) =>
        (l.slug && l.slug.toLowerCase() === alvo) ||
        String(l.dbId) === alvo ||
        l.name.toLowerCase() === alvo
    );
  }, [isCorredor, labsExibicao, corredorIdx, todosLabs, labId]);

  const labNome = labInfo?.name || (isCorredor ? '' : decodeURIComponent(labId || ''));

  const aulasHoje = useMemo(
    () => (labNome ? aulasBrutas.filter((a) => a.laboratorio === labNome) : []),
    [aulasBrutas, labNome]
  );

  const eventosHoje = useMemo(
    () =>
      labNome
        ? eventosBrutos.filter((ev) => !ev.laboratorio || ev.laboratorio === 'Todos' || ev.laboratorio === labNome)
        : [],
    [eventosBrutos, labNome]
  );

  const carregarAgendaDia = useCallback(async () => {
    const inicioDia = dayjs().startOf('day').toISOString();
    const fimDia = dayjs().endOf('day').toISOString();
    const nomesCorredor = labsAtivosRef.current.map((l) => l.name).filter(Boolean);
    if (isCorredor && nomesCorredor.length === 0) return;
    if (!isCorredor && !labNome) return;

    try {
      let aulasQuery = supabase
        .from('aulas')
        .select('id, assunto, laboratorio, horario_slot, data_inicio, data_fim, is_revisao, is_prova')
        .eq('status', 'aprovada')
        .gte('data_inicio', inicioDia)
        .lte('data_inicio', fimDia)
        .order('data_inicio', { ascending: true });

      aulasQuery = isCorredor
        ? aulasQuery.in('laboratorio', nomesCorredor)
        : aulasQuery.eq('laboratorio', labNome);

      const [{ data: aulasData, error: aErr }, { data: eventosData, error: eErr }] = await Promise.all([
        aulasQuery,
        supabase
          .from('eventos_manutencao')
          .select('id, titulo, tipo, laboratorio, data_inicio, data_fim')
          .lte('data_inicio', fimDia)
          .gte('data_fim', inicioDia),
      ]);

      if (aErr || eErr) throw aErr || eErr;

      setAulasBrutas(aulasData || []);
      setEventosBrutos(eventosData || []);

      if (isCorredor) {
        const agoraIso = new Date().toISOString();
        let { data: avisosData, error: avErr } = await supabase
          .from('avisos')
          .select('id, titulo, mensagem, prioridade, ativo, exibir_tv, expira_em, criado_em')
          .eq('ativo', true)
          .eq('exibir_tv', true)
          .or(`expira_em.is.null,expira_em.gt.${agoraIso}`)
          .order('criado_em', { ascending: false })
          .limit(20);

        if (avErr) {
          const fallback = await supabase
            .from('avisos')
            .select('id, titulo, mensagem, prioridade, ativo, criado_em')
            .order('criado_em', { ascending: false })
            .limit(10);
          avisosData = (fallback.data || []).filter((av) => av.ativo !== false);
        }

        const ativos = avisosData || [];
        const peso = { urgente: 4, alta: 3, importante: 3, media: 2, normal: 1 };
        ativos.sort((a, b) => (peso[(b.prioridade || 'normal').toLowerCase()] || 1) - (peso[(a.prioridade || 'normal').toLowerCase()] || 1));
        setAvisoCorredor(ativos[0] || null);
      }

      setUltimaAtualizacao(dayjs());
      setFalhaAtualizacao(false);
    } catch (err) {
      console.error('Erro ao carregar painel do laboratório:', err);
      setFalhaAtualizacao(true);
    } finally {
      setCarregando(false);
    }
  }, [isCorredor, labNome]);

  const agendarRefresh = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      carregarAgendaDia();
    }, 1500);
  }, [carregarAgendaDia]);

  useEffect(() => {
    if (!isCorredor || pausado || labsExibicao.length <= 1) return undefined;
    const rotacao = setInterval(() => {
      setCorredorIdx((prev) => (prev + 1) % labsExibicao.length);
    }, 15_000);
    return () => clearInterval(rotacao);
  }, [isCorredor, pausado, labsExibicao.length]);

  useEffect(() => {
    carregarAgendaDia();
    const timer = setInterval(() => setAgora(dayjs()), 30_000);
    const refresh = setInterval(carregarAgendaDia, 120_000);

    const canalNome = isCorredor ? 'painel_corredor' : `painel_lab_${labNome}`;
    const channel = supabase
      .channel(canalNome)
      .on(
        'postgres_changes',
        isCorredor
          ? { event: '*', schema: 'public', table: 'aulas' }
          : { event: '*', schema: 'public', table: 'aulas', filter: `laboratorio=eq.${labNome}` },
        agendarRefresh
      )
      .on(
        'postgres_changes',
        isCorredor
          ? { event: '*', schema: 'public', table: 'eventos_manutencao' }
          : { event: '*', schema: 'public', table: 'eventos_manutencao', filter: `laboratorio=eq.${labNome}` },
        (payload) => {
          if (isCorredor && payload?.new?.laboratorio) {
            const idxEmerg = labsAtivosRef.current.findIndex((l) => l.name === payload.new.laboratorio);
            if (idxEmerg >= 0) setCorredorIdx(idxEmerg);
          }
          agendarRefresh();
        }
      );

    if (isCorredor) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'avisos' },
        agendarRefresh
      );
    } else {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eventos_manutencao', filter: 'laboratorio=eq.Todos' },
        agendarRefresh
      );
    }

    channel.subscribe();

    return () => {
      clearInterval(timer);
      clearInterval(refresh);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(channel);
    };
  }, [isCorredor, isCorredor ? '' : labNome, carregarAgendaDia, agendarRefresh]);

  // Q59 Heartbeat + Q60 Recarga remota
  useEffect(() => {
    const hbId = isCorredor
      ? `corredor:${tipoFiltroUrl || 'geral'}`
      : `lab:${decodeURIComponent(labId || '')}`;
    const hbRotulo = isCorredor
      ? `Corredor (${tipoFiltroUrl || 'Geral'})`
      : `Porta ${labNome || decodeURIComponent(labId || '')}`;

    const enviarHeartbeat = () => {
      supabase.rpc('registrar_heartbeat', { p_id: hbId, p_rotulo: hbRotulo }).then(() => {}).catch(() => {});
    };
    enviarHeartbeat();
    const hbTimer = setInterval(enviarHeartbeat, 60_000);

    const cmdChannel = supabase
      .channel('painel_cmd')
      .on('broadcast', { event: 'recarregar' }, () => window.location.reload())
      .subscribe();

    return () => {
      clearInterval(hbTimer);
      supabase.removeChannel(cmdChannel);
    };
  }, [isCorredor, tipoFiltroUrl, labId, labNome]);

  // Sincronizar ícone de tela cheia ao sair via ESC e recarga automática às 05:00
  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    const reloadTimer = setInterval(() => {
      const n = dayjs();
      if (n.hour() === 5 && n.minute() === 0) {
        window.location.reload();
      }
    }, 60_000);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      clearInterval(reloadTimer);
    };
  }, []);

  // Wake Lock API para TVs/tablets não apagarem a tela
  useEffect(() => {
    let wakeLock = null;
    const solicitarWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Ignora se navegador/dispositivo bloquear
      }
    };
    solicitarWakeLock();
    const onVisChange = () => {
      if (document.visibilityState === 'visible') solicitarWakeLock();
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      wakeLock?.release?.().catch(() => {});
    };
  }, []);

  // Gerar QR Code localmente no navegador (funciona offline e sem envio a terceiros)
  const consultaUrl = `${window.location.origin}/#/consulta-disponibilidade?lab=${encodeURIComponent(labNome)}`;
  useEffect(() => {
    if (!labNome) return;
    QRCode.toDataURL(consultaUrl, { width: 150, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [consultaUrl, labNome]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignora se não suportado
    }
  };

  const { aulaAtual, proximasAulas, livreAte } = useMemo(() => {
    const ordenadas = (aulasHoje || [])
      .map((a) => ({
        ...a,
        ini: dayjs(a.data_inicio),
        fim: a.data_fim ? dayjs(a.data_fim) : dayjs(a.data_inicio).add(2, 'hour'),
      }))
      .sort((a, b) => a.ini.diff(b.ini));

    const atual = ordenadas.find((a) => agora.isAfter(a.ini) && agora.isBefore(a.fim)) || null;
    const proximas = ordenadas.filter((a) => a.ini.isAfter(agora));
    const ate = !atual && proximas.length > 0 ? proximas[0].ini.format('HH:mm') : null;

    return { aulaAtual: atual, proximasAulas: proximas, livreAte: ate };
  }, [aulasHoje, agora]);

  const horaAtual = agora.hour() + agora.minute() / 60;
  const foraDeHorario = horaAtual >= 22.5 || horaAtual < 6.5;
  const desatualizado = falhaAtualizacao || agora.diff(ultimaAtualizacao, 'minute') > 5;

  return (
    <Box
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        overflowY: 'auto',
        bgcolor: '#0B0F18',
        color: '#E8EDF5',
        p: { xs: 2.5, md: 5 },
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <Box>
        {/* Cabeçalho */}
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2} mb={4}>
          <Stack direction="row" spacing={2} alignItems="center">
            <img src={cesmacLogo} alt="CESMAC" style={{ height: 48 }} />
            <Box>
              <Typography variant="h4" fontWeight={800} sx={{ color: '#4AADE8' }}>
                {isCorredor
                  ? `${labNome || 'Painel Geral'} (${(corredorIdx % Math.max(labsExibicao.length, 1)) + 1}/${Math.max(labsExibicao.length, 1)})`
                  : (labNome || 'Laboratório')}
              </Typography>
              <Typography variant="body1" sx={{ color: '#A0AEC0', textTransform: 'capitalize' }}>
                {agora.format('dddd, DD [de] MMMM [de] YYYY')}
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            {isCorredor && tipoFiltroUrl && (
              <Chip
                size="small"
                color="info"
                label={`Setor: ${tipoFiltroUrl}`}
                sx={{ fontWeight: 700 }}
              />
            )}
            {foraDeHorario && (
              <Chip
                size="small"
                label="Fora do horário de aulas"
                sx={{ color: '#A0AEC0', bgcolor: 'rgba(255,255,255,0.06)' }}
              />
            )}
            <Chip
              size="small"
              color={desatualizado ? 'error' : 'default'}
              label={`Atualizado às ${ultimaAtualizacao.format('HH:mm')}`}
              sx={{ color: '#E8EDF5', bgcolor: desatualizado ? undefined : 'rgba(255,255,255,0.08)' }}
            />
            {isCorredor && labsExibicao.length > 1 && (
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Tooltip title="Laboratório anterior">
                  <IconButton
                    size="small"
                    onClick={() => setCorredorIdx((prev) => (prev - 1 + labsExibicao.length) % labsExibicao.length)}
                    sx={{ color: '#E8EDF5' }}
                  >
                    <ChevronLeftIcon />
                  </IconButton>
                </Tooltip>
                <Tooltip title={pausado ? 'Retomar rodízio (15s)' : 'Pausar rodízio'}>
                  <IconButton
                    size="small"
                    onClick={() => setPausado((p) => !p)}
                    sx={{ color: pausado ? '#FBBF24' : '#E8EDF5' }}
                  >
                    {pausado ? <PlayArrowIcon /> : <PauseIcon />}
                  </IconButton>
                </Tooltip>
                <Tooltip title="Próximo laboratório">
                  <IconButton
                    size="small"
                    onClick={() => setCorredorIdx((prev) => (prev + 1) % labsExibicao.length)}
                    sx={{ color: '#E8EDF5' }}
                  >
                    <ChevronRightIcon />
                  </IconButton>
                </Tooltip>
              </Stack>
            )}
            <Tooltip title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}>
              <IconButton onClick={toggleFullscreen} sx={{ color: '#E8EDF5' }}>
                {isFullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
              </IconButton>
            </Tooltip>
            <Typography variant="h2" fontWeight={800} sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {agora.format('HH:mm')}
            </Typography>
          </Stack>
        </Stack>

        {carregando ? (
          <Box display="flex" justifyContent="center" py={8}>
            <CircularProgress color="primary" />
          </Box>
        ) : (
          <Stack spacing={3}>
            {eventosHoje.length > 0 && (
              <Paper sx={{ p: 2.5, bgcolor: 'rgba(244, 67, 54, 0.16)', border: '1px solid #EF5350', borderRadius: 3 }}>
                <Typography variant="h6" fontWeight={700} color="#FF8A80">
                  🛠️ Bloqueio / Evento Hoje: {eventosHoje[0].titulo}
                </Typography>
              </Paper>
            )}

            {/* Status Atual */}
            <Paper
              sx={{
                p: { xs: 3, md: 4 },
                borderRadius: 3,
                bgcolor: '#131826',
                borderLeft: `8px solid ${aulaAtual ? '#EF5350' : '#66BB6A'}`,
              }}
            >
              <Chip
                label={aulaAtual ? 'OCUPADO AGORA' : livreAte ? `LIVRE ATÉ ${livreAte}` : 'LIVRE HOJE'}
                color={aulaAtual ? 'error' : 'success'}
                sx={{ fontWeight: 800, fontSize: '0.95rem', mb: 2 }}
              />
              {aulaAtual ? (
                <>
                  <Typography variant="h3" fontWeight={800} gutterBottom>
                    {aulaAtual.assunto}
                  </Typography>
                  <Typography variant="h6" sx={{ color: '#A0AEC0' }}>
                    Horário: {aulaAtual.horario_slot || `${aulaAtual.ini.format('HH:mm')} – ${aulaAtual.fim.format('HH:mm')}`}
                  </Typography>
                </>
              ) : (
                <Typography variant="h4" fontWeight={700} sx={{ color: '#E8EDF5' }}>
                  {livreAte
                    ? `Sem aulas até às ${livreAte}.`
                    : 'Nenhuma aula programada para o restante do dia.'}
                </Typography>
              )}
            </Paper>

            {/* Próximas aulas */}
            <Paper sx={{ p: 3, borderRadius: 3, bgcolor: '#131826' }}>
              <Typography variant="h6" fontWeight={700} sx={{ color: '#4AADE8', mb: 2 }}>
                Próximas Aulas Hoje
              </Typography>
              {proximasAulas.length === 0 ? (
                <Typography variant="body1" sx={{ color: '#A0AEC0' }}>
                  Nenhuma próxima aula para hoje.
                </Typography>
              ) : (
                <Stack divider={<Divider sx={{ borderColor: 'rgba(255,255,255,0.08)' }} />} spacing={1.5}>
                  {proximasAulas.slice(0, 5).map((a) => (
                    <Stack key={a.id} direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="h6" fontWeight={600}>
                        {a.assunto}
                      </Typography>
                      <Chip
                        label={a.horario_slot || `${a.ini.format('HH:mm')} – ${a.fim.format('HH:mm')}`}
                        variant="outlined"
                        sx={{ color: '#E8EDF5', borderColor: 'rgba(255,255,255,0.25)', fontWeight: 700 }}
                      />
                    </Stack>
                  ))}
                </Stack>
              )}
            </Paper>
          </Stack>
        )}
      </Box>

      {/* Rodapé com Aviso do Corredor + QR Code local */}
      <Stack spacing={2} mt={4} pt={2} borderTop="1px solid rgba(255,255,255,0.1)">
        {isCorredor && avisoCorredor && (
          <Paper
            sx={{
              p: 1.5,
              px: 2.5,
              borderRadius: 2,
              bgcolor: ['urgente', 'alta', 'importante'].includes((avisoCorredor.prioridade || '').toLowerCase())
                ? 'rgba(239, 83, 80, 0.2)'
                : 'rgba(30, 126, 200, 0.18)',
              border: '1px solid',
              borderColor: ['urgente', 'alta', 'importante'].includes((avisoCorredor.prioridade || '').toLowerCase())
                ? '#EF5350'
                : '#4AADE8',
            }}
          >
            <Typography variant="subtitle1" fontWeight={700} sx={{ color: '#E8EDF5' }}>
              📢 {avisoCorredor.titulo}:{' '}
              <Box component="span" sx={{ fontWeight: 400, color: '#CBD5E1' }}>
                {avisoCorredor.mensagem}
              </Box>
            </Typography>
          </Paper>
        )}
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              Consulte a disponibilidade completa pelo celular
            </Typography>
            <Typography variant="body2" sx={{ color: '#A0AEC0' }}>
              Aponte a câmera para o QR Code ao lado para ver os horários livres deste laboratório.
            </Typography>
          </Box>
          {qrDataUrl && (
            <Box sx={{ bgcolor: '#ffffff', p: 1, borderRadius: 2 }}>
              <img src={qrDataUrl} alt={`QR Code ${labNome}`} width={110} height={110} style={{ display: 'block' }} />
            </Box>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
