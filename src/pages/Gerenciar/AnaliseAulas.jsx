import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseConfig';
import useFiltroPersistido from '../../hooks/useFiltroPersistido';
import EmptyState from '../../components/EmptyState';

import {
    Container,
    Typography,
    Box,
    Paper,
    Grid,
    CircularProgress,
    Alert,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    Chip,
    OutlinedInput,
    Button
} from '@mui/material';
import { Bar, Pie } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend,
    ArcElement
} from 'chart.js';
import { LISTA_CURSOS } from '../../constants/cursos';
import { useLaboratorios } from '../../hooks/useLaboratorios';
import { CURSO_COLORS } from '../../constants/cursoColors';
import { agruparAulasPorGrupo } from '../../utils/agruparAulasGrupo';
import HeatmapOcupacao from '../../components/HeatmapOcupacao';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';

dayjs.locale('pt-br');
ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement);

const PIE_CHART_COLORS = ['#42a5f5', '#ab47bc', '#ffa726', '#66bb6a', '#ef5350', '#26c6da', '#78909c'];

function AnaliseAulas() {
    const { todos: laboratorios = [] } = useLaboratorios();
    const [propostas, setPropostas] = useState([]);
    const [aulas, setAulas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Estados dos gráficos
    const [chartDataAulasPorEntidade, setChartDataAulasPorEntidade] = useState(null);
    const [chartDataTipoAtividade, setChartDataTipoAtividade] = useState(null);
    const [chartDataPorLaboratorio, setChartDataPorLaboratorio] = useState(null);
    const [chartDataPorDiaSemana, setChartDataPorDiaSemana] = useState(null);
    const [chartDataPorTurno, setChartDataPorTurno] = useState(null);
    const [chartDataPorMes, setChartDataPorMes] = useState(null);
    const [chartDataPropostaAprovacao, setChartDataPropostaAprovacao] = useState(null);
    // Gráficos de provas
    const [chartDataProvasPorCurso, setChartDataProvasPorCurso] = useState(null);
    const [chartDataProvasPorMes, setChartDataProvasPorMes] = useState(null);
    const [chartDataProvasPorLab, setChartDataProvasPorLab] = useState(null);
    const [totalProvas, setTotalProvas] = useState(0);

    const location = useLocation();
    const navigate = useNavigate();
    const [cursosFiltro, setCursosFiltro] = useFiltroPersistido('analise_aulas_cursos', []);
    const [laboratoriosFiltro, setLaboratoriosFiltro] = useFiltroPersistido('analise_aulas_labs', []);
    const [anoFiltro, setAnoFiltro] = useFiltroPersistido('analise_aulas_ano', dayjs().year());
    const [anosDisponiveis, setAnosDisponiveis] = useState([]);

    useEffect(() => {
        if (location.state?.scrollTo === 'provas') {
            setTimeout(() => {
                const el = document.getElementById('secao-provas');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
            }, 500);
        }
    }, [location.state]);

    const chartRefs = {
        aulasPorEntidade: useRef(null),
        tipoAtividade: useRef(null),
        porLaboratorio: useRef(null),
        porDiaSemana: useRef(null),
        porTurno: useRef(null),
        porMes: useRef(null),
        propostaAprovacao: useRef(null),
        provasPorCurso: useRef(null),
        provasPorMes: useRef(null),
        provasPorLab: useRef(null),
    };

    const fetchAulas = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            let queryRef = supabase.from('aulas').select('*, aula_cursos(curso)');

            if (laboratoriosFiltro.length > 0) {
                queryRef = queryRef.in('laboratorio', laboratoriosFiltro);
            }

            if (anoFiltro) {
                const startOfYear = dayjs().year(anoFiltro).startOf('year').toISOString();
                const endOfYear = dayjs().year(anoFiltro).endOf('year').toISOString();
                queryRef = queryRef.gte('data_inicio', startOfYear).lte('data_inicio', endOfYear);
            }

            const { data, error } = await queryRef;
            if (error) throw error;

            const isStatusAprovado = (st) => {
                if (!st) return true;
                const s = String(st).toLowerCase().trim();
                return s !== 'rejeitada' && s !== 'rejeitado' && s !== 'cancelada' && s !== 'cancelado' && s !== 'pendente';
            };

            const isProvaCheck = (a) => {
                if (!a) return false;
                if (a.is_prova === true || a.is_prova === 'true' || a.is_prova === 1 || a.isProva === true || a.isProva === 'true') return true;
                const tAtividade = String(a.tipo_atividade || '').toLowerCase();
                const tTipo = String(a.tipo || '').toLowerCase();
                const tAssunto = String(a.assunto || '').toLowerCase();
                return tAtividade.includes('prova') || tAtividade.includes('avaliac') || tAtividade.includes('avaliaç') ||
                       tTipo.includes('prova') || tTipo.includes('avaliac') || tTipo.includes('avaliaç') ||
                       tAssunto.includes('prova') || tAssunto.includes('avaliac') || tAssunto.includes('avaliaç');
            };

            const isRevisaoCheck = (a) => {
                if (!a) return false;
                if (a.is_revisao === true || a.is_revisao === 'true' || a.is_revisao === 1 || a.isRevisao === true || a.isRevisao === 'true') return true;
                const tAtividade = String(a.tipo_atividade || '').toLowerCase();
                const tTipo = String(a.tipo || '').toLowerCase();
                const tAssunto = String(a.assunto || '').toLowerCase();
                return tAtividade.includes('revis') || tAtividade.includes('reforco') || tAtividade.includes('monitoria') ||
                       tTipo.includes('revis') || tTipo.includes('reforco') || tTipo.includes('monitoria') ||
                       tAssunto.includes('revisão') || tAssunto.includes('revisao');
            };

            let listaCompleta = (data || []).map(a => ({
                id: a.id,
                ...a,
                cursos: a.aula_cursos?.map(ac => ac.curso) || a.cursos || [],
                tipoAtividade: a.tipo_atividade || a.tipoAtividade || 'Não especificado',
                laboratorioSelecionado: a.laboratorio,
                horarioSlotString: a.horario_slot,
                dataInicio: a.data_inicio,
                isProva: isProvaCheck(a),
                isRevisao: isRevisaoCheck(a)
            }));

            if (cursosFiltro.length > 0) {
                listaCompleta = listaCompleta.filter(aula =>
                    aula.cursos && aula.cursos.some(curso => cursosFiltro.includes(curso))
                );
            }

            setPropostas(listaCompleta);
            setAulas(listaCompleta.filter(a => isStatusAprovado(a.status)));

        } catch (err) {
            console.error("Erro ao buscar aulas para análise:", err);
            setError("Não foi possível carregar os dados para análise.");
        } finally {
            setLoading(false);
        }
    }, [laboratoriosFiltro, cursosFiltro, anoFiltro]);


    // Efeito para popular os anos disponíveis (exemplo: 2023, 2024, 2025)
    useEffect(() => {
        const currentYear = dayjs().year();
        const years = [];
        for (let i = currentYear; i >= currentYear - 2; i--) {
            years.push(i);
        }
        setAnosDisponiveis(years);
    }, []);

    useEffect(() => {
        fetchAulas();
    }, [fetchAulas]);

    useEffect(() => {
        if (propostas.length > 0) {
            const propostasUnicas = agruparAulasPorGrupo(propostas);
            const countsStatus = {
                'Aprovada': 0,
                'Pendente': 0,
                'Rejeitada': 0
            };

            propostasUnicas.forEach(p => {
                const st = p.status ? p.status.charAt(0).toUpperCase() + p.status.slice(1) : 'Indefinido';
                if (countsStatus.hasOwnProperty(st)) {
                    countsStatus[st]++;
                } else {
                    countsStatus['Outros'] = (countsStatus['Outros'] || 0) + 1;
                }
            });

            setChartDataPropostaAprovacao({
                labels: Object.keys(countsStatus).filter(k => countsStatus[k] > 0),
                datasets: [{
                    data: Object.values(countsStatus).filter(v => v > 0),
                    backgroundColor: ['#66bb6a', '#ffa726', '#ef5350', '#bdbdbd']
                }]
            });
        } else {
            setChartDataPropostaAprovacao(null);
        }
    }, [propostas]);

    useEffect(() => {
        if (aulas.length > 0) {
            const aulasUnicas = agruparAulasPorGrupo(aulas);
            const counts = {
                aulasPorEntidade: {}, // NOVO: Contador unificado
                tipoAtividade: {},
                porLaboratorio: {},
                porDiaSemana: { 'Domingo': 0, 'Segunda': 0, 'Terça': 0, 'Quarta': 0, 'Quinta': 0, 'Sexta': 0, 'Sábado': 0 },
                porTurno: { 'Matutino': 0, 'Vespertino': 0, 'Noturno': 0, 'Outro': 0 },
                porMes: {}
            };

            // Contagem por laboratório usa linhas individuais (cada lab usado = 1 uso do lab)
            aulas.forEach(aula => {
                const lab = aula.laboratorioSelecionado || aula.laboratorio || 'Não especificado';
                counts.porLaboratorio[lab] = (counts.porLaboratorio[lab] || 0) + 1;
            });

            // Contagens gerais usam aulas únicas (agrupadas por grupo_id)
            aulasUnicas.forEach(aula => {
                const cursosDaAula = aula.cursos || [];
                const rawDate = aula.dataInicio || aula.data_inicio;
                const dataInicio = rawDate?.toDate ? dayjs(rawDate.toDate()) : (rawDate ? dayjs(rawDate) : null);

                // --- LÓGICA UNIFICADA PARA O GRÁFICO PRINCIPAL ---
                if (cursosDaAula.length === 1) {
                    const cursoInfo = LISTA_CURSOS.find(c => c.value === cursosDaAula[0]);
                    const cursoLabel = cursoInfo ? cursoInfo.label : cursosDaAula[0];
                    counts.aulasPorEntidade[cursoLabel] = (counts.aulasPorEntidade[cursoLabel] || 0) + 1;
                } else if (cursosDaAula.length > 1) {
                    const combinacaoLabel = [...cursosDaAula].sort().map(id => LISTA_CURSOS.find(c => c.value === id)?.label || id).join(' & ');
                    counts.aulasPorEntidade[combinacaoLabel] = (counts.aulasPorEntidade[combinacaoLabel] || 0) + 1;
                }
                // --- FIM DA LÓGICA UNIFICADA ---

                const tipo = aula.tipoAtividade || aula.tipo_atividade || 'Não especificado';
                counts.tipoAtividade[tipo] = (counts.tipoAtividade[tipo] || 0) + 1;

                if (dataInicio && dataInicio.isValid()) {
                    const diaIndex = dataInicio.day();
                    const diasMap = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
                    const diaCapitalizado = diasMap[diaIndex];
                    if (counts.porDiaSemana.hasOwnProperty(diaCapitalizado)) {
                        counts.porDiaSemana[diaCapitalizado]++;
                    }

                    const hora = dataInicio.hour();
                    if (hora >= 7 && hora < 12) counts.porTurno['Matutino']++;
                    else if (hora >= 12 && hora < 18) counts.porTurno['Vespertino']++;
                    else if (hora >= 18 && hora < 23) counts.porTurno['Noturno']++;
                    else counts.porTurno['Outro']++;

                    const mes = dataInicio.format('MMMM').toLowerCase();
                    counts.porMes[mes] = (counts.porMes[mes] || 0) + 1;
                }
            });

            // Gráfico 1: Aulas por Entidade (Cursos e Combinações)
            const sortedAulasPorEntidade = Object.entries(counts.aulasPorEntidade).sort(([, a], [, b]) => a - b);
            const entidadeLabels = sortedAulasPorEntidade.map(([label]) => label);
            const entidadeCores = entidadeLabels.map(label => {
                const primeiroCurso = label.split(' & ')[0];
                const cursoInfo = LISTA_CURSOS.find(c => c.label === primeiroCurso);
                return cursoInfo ? CURSO_COLORS[cursoInfo.value] || CURSO_COLORS.default : CURSO_COLORS.default;
            });
            setChartDataAulasPorEntidade({
                labels: entidadeLabels,
                datasets: [{
                    label: 'Número de Aulas',
                    data: sortedAulasPorEntidade.map(([, count]) => count),
                    backgroundColor: entidadeCores,
                    borderColor: entidadeCores.map(c => c.replace('0.7', '1')),
                    borderWidth: 1,
                }],
            });

            // Outros gráficos permanecem iguais...
            setChartDataTipoAtividade({
                labels: Object.keys(counts.tipoAtividade),
                datasets: [{ data: Object.values(counts.tipoAtividade), backgroundColor: PIE_CHART_COLORS }],
            });

            const sortedLabs = Object.entries(counts.porLaboratorio).sort(([, a], [, b]) => b - a);
            setChartDataPorLaboratorio({
                labels: sortedLabs.map(([label]) => label),
                datasets: [{ data: sortedLabs.map(([, count]) => count), backgroundColor: PIE_CHART_COLORS }],
            });

            setChartDataPorDiaSemana({
                labels: Object.keys(counts.porDiaSemana),
                datasets: [{
                    label: 'Volume por Dia da Semana',
                    data: Object.values(counts.porDiaSemana),
                    backgroundColor: 'rgba(33, 150, 243, 0.7)',
                }],
            });

            setChartDataPorTurno({
                labels: Object.keys(counts.porTurno).filter((_, i) => Object.values(counts.porTurno)[i] > 0),
                datasets: [{ data: Object.values(counts.porTurno).filter(c => c > 0), backgroundColor: PIE_CHART_COLORS }],
            });

            // Gráfico 6: Volume por Mês
            const mesesOrdem = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
            const dadosMes = mesesOrdem.map(mes => counts.porMes[mes] || 0);
            const labelsMes = mesesOrdem.map(mes => mes.charAt(0).toUpperCase() + mes.slice(1));

            setChartDataPorMes({
                labels: labelsMes,
                datasets: [{
                    label: 'Número de Aulas',
                    data: dadosMes,
                    backgroundColor: 'rgba(255, 99, 132, 0.7)',
                    borderColor: 'rgba(255, 99, 132, 1)',
                    borderWidth: 1,
                }],
            });

        } else {
            setChartDataAulasPorEntidade(null);
            setChartDataTipoAtividade(null);
            setChartDataPorLaboratorio(null);
            setChartDataPorDiaSemana(null);
            setChartDataPorTurno(null);
            setChartDataPorMes(null);
        }

        // --- GRÁFICOS DE PROVAS ---
        const provas = aulas.filter(a => a.isProva);
        const provasUnicas = agruparAulasPorGrupo(provas);
        setTotalProvas(provasUnicas.length);

        if (provasUnicas.length > 0) {
            const mesesOrdem = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

            const porCurso = {};
            const porMes   = {};
            const porLab   = {};

            provas.forEach(prova => {
                const lab = prova.laboratorioSelecionado || prova.laboratorio || 'N/A';
                porLab[lab] = (porLab[lab] || 0) + 1;
            });

            provasUnicas.forEach(prova => {
                const rawDate = prova.dataInicio || prova.data_inicio;
                const dataProva = rawDate?.toDate ? dayjs(rawDate.toDate()) : (rawDate ? dayjs(rawDate) : null);
                const cursosDaProva = prova.cursos || [];

                // por curso
                if (cursosDaProva.length === 1) {
                    const label = LISTA_CURSOS.find(c => c.value === cursosDaProva[0])?.label || cursosDaProva[0];
                    porCurso[label] = (porCurso[label] || 0) + 1;
                } else if (cursosDaProva.length > 1) {
                    const label = cursosDaProva.map(id => LISTA_CURSOS.find(c => c.value === id)?.label || id).join(' & ');
                    porCurso[label] = (porCurso[label] || 0) + 1;
                }

                // por mês
                if (dataProva && dataProva.isValid()) {
                    const mes = dataProva.format('MMMM').toLowerCase();
                    porMes[mes] = (porMes[mes] || 0) + 1;
                }
            });

            // Gráfico provas por curso
            const sortedCurso = Object.entries(porCurso).sort(([,a],[,b]) => b - a);
            setChartDataProvasPorCurso({
                labels: sortedCurso.map(([l]) => l),
                datasets: [{ label: 'Provas', data: sortedCurso.map(([,v]) => v), backgroundColor: 'rgba(244, 67, 54, 0.7)', borderColor: 'rgba(244, 67, 54, 1)', borderWidth: 1 }],
            });

            // Gráfico provas por mês
            setChartDataProvasPorMes({
                labels: mesesOrdem.map(m => m.charAt(0).toUpperCase() + m.slice(1)),
                datasets: [{ label: 'Provas', data: mesesOrdem.map(m => porMes[m] || 0), backgroundColor: 'rgba(244, 67, 54, 0.6)', borderColor: 'rgba(244, 67, 54, 1)', borderWidth: 1 }],
            });

            // Gráfico provas por laboratório
            const sortedLab = Object.entries(porLab).sort(([,a],[,b]) => b - a);
            setChartDataProvasPorLab({
                labels: sortedLab.map(([l]) => l),
                datasets: [{ data: sortedLab.map(([,v]) => v), backgroundColor: PIE_CHART_COLORS }],
            });
        } else {
            setChartDataProvasPorCurso(null);
            setChartDataProvasPorMes(null);
            setChartDataProvasPorLab(null);
        }
    }, [aulas]);

    const createOptions = (title, isHorizontal = false) => ({
        indexAxis: isHorizontal ? 'y' : 'x',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, title: { display: false } },
        scales: { x: { beginAtZero: true, grace: '5%' }, y: { beginAtZero: true } }
    });

    const createPieOptions = (title) => ({
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { position: 'right', labels: { boxWidth: 12, font: { size: 12 } } },
            title: { display: false },
        },
    });

    const handleDownloadChart = (chartRefKey, title) => {
        const chartRef = chartRefs[chartRefKey].current;
        if (chartRef) {
            const link = document.createElement('a');
            link.href = chartRef.toBase64Image('image/png', 1);
            link.download = `${title.replace(/ /g, '_')}_${dayjs().format('YYYY-MM-DD')}.png`;
            link.click();
        }
    };

    const renderChart = (chartData, refKey, title, type) => {
        if (!chartData || chartData.labels.length === 0) return null;

        const ChartComponent = type === 'pie' ? Pie : Bar;
        const options = type === 'pie' ? createPieOptions(title) : createOptions(title, refKey === 'aulasPorEntidade');

        return (
            <Paper elevation={3} sx={{ p: 2, height: '500px', display: 'flex', flexDirection: 'column' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                    <Typography variant="h6" component="h3" sx={{ ml: 1, fontSize: '1.1rem' }}>{title}</Typography>
                    <Button size="small" variant="outlined" onClick={() => handleDownloadChart(refKey, title)}>Baixar</Button>
                </Box>
                <Box sx={{ flexGrow: 1, position: 'relative' }}>
                    <ChartComponent ref={chartRefs[refKey]} options={options} data={chartData} />
                </Box>
            </Paper>
        );
    };

    if (loading) { return <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}><CircularProgress /></Box>; }
    if (error) { return <Alert severity="error" sx={{ mt: 4 }}>{error}</Alert>; }

    return (
        <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
            <Typography variant="h4" component="h1" gutterBottom align="center" sx={{ fontWeight: 'bold' }}>
                Dashboard de Análise de Aulas
            </Typography>

            {/* Painel Semana em Risco */}
            {(() => {
                const inicioSemana = dayjs().startOf('week');
                const fimSemana = dayjs().endOf('week');
                const aulasSemana = aulas.filter(a => {
                    if (!a.dataInicio) return false;
                    const d = dayjs(a.dataInicio.toDate ? a.dataInicio.toDate() : a.dataInicio);
                    return d.isAfter(inicioSemana) && d.isBefore(fimSemana);
                });

                const contagemLabsSemana = {};
                aulasSemana.forEach(a => {
                    const lab = a.laboratorioSelecionado || 'Outro';
                    contagemLabsSemana[lab] = (contagemLabsSemana[lab] || 0) + 1;
                });

                const labsDisputados = Object.entries(contagemLabsSemana).sort(([, a], [, b]) => b - a).slice(0, 3);

                return (
                    <Paper elevation={0} sx={{ p: 2.5, mb: 4, bgcolor: '#fffbe6', border: '1px solid #ffe58f', borderRadius: 2 }}>
                        <Typography variant="h6" fontWeight="bold" color="#d48806" sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                            ⚠️ Painel "Semana em Risco" — Ocupação Alta de Laboratórios
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                            Laboratórios com maior volume de agendamentos para esta semana ({inicioSemana.format('DD/MM')} a {fimSemana.format('DD/MM')}):
                        </Typography>
                        <Box display="flex" gap={1.5} flexWrap="wrap">
                            {labsDisputados.length > 0 ? (
                                labsDisputados.map(([lab, q]) => (
                                    <Chip
                                        key={lab}
                                        label={`🏛️ ${lab}: ${q} aula(s) esta semana`}
                                        color={q >= 5 ? "error" : "warning"}
                                        sx={{ fontWeight: 'bold' }}
                                    />
                                ))
                            ) : (
                                <Typography variant="body2" color="text.secondary">Nenhuma saturação identificada para esta semana.</Typography>
                            )}
                        </Box>
                    </Paper>
                );
            })()}

            <HeatmapOcupacao aulas={aulas} />

            <Paper elevation={2} sx={{ p: 2, mb: 4, mt: 3 }}>
                <Typography variant="h6" gutterBottom>Filtros</Typography>
                <Grid container spacing={2}>
                    <Grid item xs={12} sm={4} sx={{ width: '100%' }}>
                        <FormControl fullWidth size="small" sx={{ minWidth: { xs: '100%', sm: 170 }, width: '100%' }}>
                            <InputLabel shrink notched>Laboratório(s)</InputLabel>
                            <Select 
                                multiple 
                                value={laboratoriosFiltro} 
                                onChange={(e) => setLaboratoriosFiltro(e.target.value)} 
                                input={<OutlinedInput notched label="Laboratório(s)" />} 
                                renderValue={(selected) => {
                                    if (!selected || selected.length === 0) return <span style={{ opacity: 0.7 }}>Todos os laboratórios</span>;
                                    if (selected.length > 2) {
                                        return (
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                <Chip size="small" label={`${selected.length} selecionados`} color="primary" sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700 }} />
                                                <Typography variant="caption" noWrap color="text.secondary" sx={{ maxWidth: { xs: 120, sm: 180 } }}>
                                                    {selected.slice(0, 2).join(', ')}...
                                                </Typography>
                                            </Box>
                                        );
                                    }
                                    return (
                                        <Box sx={{ display: 'flex', flexWrap: 'nowrap', gap: 0.5, overflow: 'hidden' }}>
                                            {selected.map((value) => (
                                                <Chip 
                                                    key={value} 
                                                    label={value} 
                                                    size="small" 
                                                    sx={{ 
                                                        maxWidth: { xs: 130, sm: 180 }, 
                                                        height: 22,
                                                        fontSize: '0.72rem',
                                                        '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', px: 1 } 
                                                    }} 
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
                                {laboratorios.map(l => <MenuItem key={l.id || l.name} value={l.name}>{l.name}</MenuItem>)}
                            </Select>
                        </FormControl>
                    </Grid>
                    <Grid item xs={12} sm={4} sx={{ width: '100%' }}>
                        <FormControl fullWidth size="small" sx={{ minWidth: { xs: '100%', sm: 160 }, width: '100%' }}>
                            <InputLabel shrink notched>Curso(s)</InputLabel>
                            <Select 
                                multiple 
                                value={cursosFiltro} 
                                onChange={(e) => setCursosFiltro(e.target.value)} 
                                input={<OutlinedInput notched label="Curso(s)" />} 
                                renderValue={(selected) => {
                                    if (!selected || selected.length === 0) return <span style={{ opacity: 0.7 }}>Todos os cursos</span>;
                                    if (selected.length > 2) {
                                        return (
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                <Chip size="small" label={`${selected.length} selecionados`} color="primary" sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700 }} />
                                                <Typography variant="caption" noWrap color="text.secondary" sx={{ maxWidth: { xs: 120, sm: 180 } }}>
                                                    {selected.map(value => LISTA_CURSOS.find(c => c.value === value)?.label || value).slice(0, 2).join(', ')}...
                                                </Typography>
                                            </Box>
                                        );
                                    }
                                    return (
                                        <Box sx={{ display: 'flex', flexWrap: 'nowrap', gap: 0.5, overflow: 'hidden' }}>
                                            {selected.map(value => (
                                                <Chip 
                                                    key={value} 
                                                    label={LISTA_CURSOS.find(c => c.value === value)?.label || value} 
                                                    size="small" 
                                                    sx={{ 
                                                        maxWidth: { xs: 130, sm: 180 }, 
                                                        height: 22,
                                                        fontSize: '0.72rem',
                                                        '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', px: 1 } 
                                                    }} 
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
                                {LISTA_CURSOS.map(c => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
                            </Select>
                        </FormControl>
                    </Grid>
                    <Grid item xs={12} sm={4}>
                        <FormControl fullWidth size="small">
                            <InputLabel>Ano</InputLabel>
                            <Select value={anoFiltro} onChange={(e) => setAnoFiltro(e.target.value)} label="Ano">
                                {anosDisponiveis.map(ano => <MenuItem key={ano} value={ano}>{ano}</MenuItem>)}
                            </Select>
                        </FormControl>
                    </Grid>
                </Grid>
            </Paper>

            {propostas.length === 0 ? (
                <EmptyState
                    title="Nenhuma proposta de aula encontrada"
                    description="Ajuste os filtros acima para visualizar os dados ou proponha uma nova aula."
                    action={
                        (cursosFiltro.length > 0 || laboratoriosFiltro.length > 0)
                            ? {
                                label: 'Limpar filtros',
                                variant: 'outlined',
                                onClick: () => {
                                    setCursosFiltro([]);
                                    setLaboratoriosFiltro([]);
                                },
                            }
                            : {
                                label: '+ Propor Aula',
                                onClick: () => navigate('/propor-aula'),
                            }
                    }
                />
            ) : (
                <Grid container spacing={3}>
                    {/* NOVO GRÁFICO: Proposta vs. Aprovação */}
                    <Grid item xs={12}>{renderChart(chartDataPropostaAprovacao, 'propostaAprovacao', 'Métrica de Proposta vs. Aprovação', 'pie')}</Grid>

                    {aulas.length > 0 && (
                        <>
                            {/* GRÁFICO PRINCIPAL UNIFICADO */}
                            <Grid item xs={12}>{renderChart(chartDataAulasPorEntidade, 'aulasPorEntidade', 'Volume de Aulas por Curso / Combinação', 'bar')}</Grid>

                            {/* GRÁFICOS SECUNDÁRIOS */}
                            <Grid item xs={12} md={6} lg={4}>{renderChart(chartDataPorLaboratorio, 'porLaboratorio', 'Uso por Laboratório', 'pie')}</Grid>
                            <Grid item xs={12} md={6} lg={4}>{renderChart(chartDataTipoAtividade, 'tipoAtividade', 'Tipos de Atividade', 'pie')}</Grid>
                            <Grid item xs={12} md={6} lg={4}>{renderChart(chartDataPorTurno, 'porTurno', 'Distribuição por Turno', 'pie')}</Grid>
                            <Grid item xs={12}>{renderChart(chartDataPorDiaSemana, 'porDiaSemana', 'Volume por Dia da Semana', 'bar')}</Grid>
                            <Grid item xs={12}>{renderChart(chartDataPorMes, 'porMes', 'Volume de Aulas por Mês', 'bar')}</Grid>
                        </>
                    )}
                    {aulas.length === 0 && (
                        <Grid item xs={12}>
                            <Alert severity="warning">Nenhuma aula aprovada encontrada para gerar os gráficos de uso. O gráfico de Proposta vs. Aprovação está visível.</Alert>
                        </Grid>
                    )}

                    {/* ── Seção de Provas ── */}
                    <Grid item xs={12}>
                        <Paper id="secao-provas" elevation={2} sx={{ p: 2, mt: 2, borderLeft: '5px solid #f44336' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                                <Typography variant="h6" fontWeight="bold">📝 Análise de Provas</Typography>
                                <Chip label={`${totalProvas} prova${totalProvas !== 1 ? 's' : ''} no período`}
                                    sx={{ bgcolor: 'rgba(244,67,54,0.12)', color: '#f44336', fontWeight: 'bold' }} size="small" />
                            </Box>
                            {totalProvas === 0 ? (
                                <Alert severity="info">Nenhuma prova encontrada para os filtros selecionados.</Alert>
                            ) : (
                                <Grid container spacing={3} sx={{ mt: 0 }}>
                                    <Grid item xs={12}>{renderChart(chartDataProvasPorCurso, 'provasPorCurso', 'Provas por Curso', 'bar')}</Grid>
                                    <Grid item xs={12} md={6}>{renderChart(chartDataProvasPorMes, 'provasPorMes', 'Distribuição de Provas por Mês', 'bar')}</Grid>
                                    <Grid item xs={12} md={6}>{renderChart(chartDataProvasPorLab, 'provasPorLab', 'Provas por Laboratório', 'pie')}</Grid>
                                </Grid>
                            )}
                        </Paper>
                    </Grid>
                </Grid>
            )}
        </Container>
    );
}

export default AnaliseAulas;
