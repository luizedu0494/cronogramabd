import React, { useState, useEffect } from 'react';
import { supabase } from './supabaseConfig';
import {
    Container, Typography, Box, Paper, CircularProgress, Alert,
    FormControl, InputLabel, Select, MenuItem, Grid, Card, CardContent,
    useTheme, Button
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { Bar, Pie } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement } from 'chart.js';
import dayjs from 'dayjs';


ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement);

const CURRENT_YEAR = dayjs().year();
const YEARS = Array.from({ length: 5 }, (_, i) => CURRENT_YEAR - i);

function AnaliseEstatisticas() {
    const theme = useTheme();
    const [selectedYear, setSelectedYear] = useState(CURRENT_YEAR);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [stats, setStats] = useState(null);
    const [explicacaoIA, setExplicacaoIA] = useState('');
    const [gerandoExplicacao, setGerandoExplicacao] = useState(false);

    const handleGerarExplicacaoIA = async () => {
        if (!stats) return;
        setGerandoExplicacao(true);
        try {
            const totalAulas = stats.totalAulas || 0;
            const labs = Object.keys(stats.aulasPorLaboratorio || {});
            const topLab = labs.sort((a, b) => stats.aulasPorLaboratorio[b] - stats.aulasPorLaboratorio[a])[0] || 'N/A';
            const topLabCount = stats.aulasPorLaboratorio[topLab] || 0;
            const meses = stats.aulasPorMes || [];
            const maxMesIdx = meses.indexOf(Math.max(...meses));
            const nomesMeses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
            const picoMes = nomesMeses[maxMesIdx] || 'N/A';

            const prompt = `Analise os seguintes dados estatísticos do CronoLab no ano de ${selectedYear}:
- Total de Aulas Aprovadas: ${totalAulas}
- Laboratório Mais Utilizado: ${topLab} (${topLabCount} aulas)
- Mês de Maior Pico de Agendamentos: ${picoMes}
- Distribuição por Mês (Jan-Dez): ${meses.join(', ')}

Forneça um resumo executivo claro, profissional e sucinto (até 3 parágrafos) com destaques e recomendações para a gestão dos laboratórios.`;

            const { data: { session } } = await supabase.auth.getSession();
            const headers = { 'Content-Type': 'application/json' };
            if (session?.access_token) {
                headers['Authorization'] = `Bearer ${session.access_token}`;
            }

            const response = await fetch('/api/groq', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    payload: {
                        model: 'llama-3.1-8b-instant',
                        messages: [
                            { role: 'system', content: 'Você é um especialista em análise estatística de uso de infraestrutura acadêmica.' },
                            { role: 'user', content: prompt }
                        ],
                        temperature: 0.3,
                        max_tokens: 500
                    }
                })
            });

            if (response.ok) {
                const data = await response.json();
                const textoIA = data.choices?.[0]?.message?.content;
                if (textoIA) {
                    setExplicacaoIA(textoIA);
                    return;
                }
            }

            setExplicacaoIA(
                `📊 Resumo da Análise: Em ${selectedYear}, foram contabilizadas ${totalAulas} aulas aprovadas. ` +
                `O laboratório com maior ocupação foi o '${topLab}' (${topLabCount} agendamentos). ` +
                `O mês de maior pico de uso foi ${picoMes}.`
            );
        } catch (err) {
            console.error("Erro ao gerar explicação por IA:", err);
            const totalAulas = stats.totalAulas || 0;
            setExplicacaoIA(`📊 Resumo da Análise (${selectedYear}): Total de ${totalAulas} aulas aprovadas. Destaque para o mês de maior ocupação do período.`);
        } finally {
            setGerandoExplicacao(false);
        }
    };


    const fetchData = async (year) => {
        setLoading(true);
        setError(null);
        try {
            const startOfYear = dayjs(`${year}-01-01`).startOf('year').toISOString();
            const endOfYear = dayjs(`${year}-12-31`).endOf('year').toISOString();

            // 1. Aulas Aprovadas por Mês no Supabase
            const { data: aulasData, error: fetchErr } = await supabase
                .from('aulas')
                .select('*')
                .gte('data_inicio', startOfYear)
                .lte('data_inicio', endOfYear)
                .eq('status', 'aprovada');

            if (fetchErr) throw fetchErr;

            const aulasPorMes = Array(12).fill(0);
            const aulasPorLaboratorio = {};
            const aulasPorCurso = {};

            (aulasData || []).forEach(aula => {
                const dateObj = aula.data_inicio ? dayjs(aula.data_inicio) : null;
                if (dateObj && dateObj.isValid()) {
                    const mes = dateObj.month(); // 0-11
                    aulasPorMes[mes]++;
                }

                // Estatísticas por Laboratório
                const lab = aula.laboratorio || aula.laboratorioSelecionado || 'Não especificado';
                aulasPorLaboratorio[lab] = (aulasPorLaboratorio[lab] || 0) + 1;

                // Estatísticas por Curso
                const cursosList = aula.cursos || (aula.curso ? [aula.curso] : []);
                cursosList.forEach(c => {
                    aulasPorCurso[c] = (aulasPorCurso[c] || 0) + 1;
                });
            });

            // 2. Contagem de Usuários no Supabase
            let totalUsers = 0;
            if (year === CURRENT_YEAR) {
                const { count, error: userErr } = await supabase
                    .from('users')
                    .select('*', { count: 'exact', head: true });
                if (!userErr) totalUsers = count || 0;
            }

            setStats({
                aulasPorMes,
                aulasPorLaboratorio,
                aulasPorCurso,
                totalUsers,
                totalAulas: (aulasData || []).length
            });

        } catch (err) {
            console.error("Erro ao buscar estatísticas:", err);
            setError("Não foi possível carregar as estatísticas do sistema.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData(selectedYear);
    }, [selectedYear]);

const DEFAULT_CHART_COLORS = [
    '#1E7EC8', '#0097A7', '#D4940A', '#9C27B0', '#2E7D32',
    '#4AADE8', '#4DD0E1', '#F5C518', '#607D8B', '#E91E63'
];

    const getChartColor = (index) => {
        const paletteColors = theme.palette.chartColors || DEFAULT_CHART_COLORS;
        return paletteColors[index % paletteColors.length];
    };

    const aulasPorMesChartData = {
        labels: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
        datasets: [
            {
                label: 'Aulas Aprovadas',
                data: stats?.aulasPorMes || [],
                backgroundColor: theme.palette.primary.main,
            },
        ],
    };

    const aulasPorLaboratorioChartData = {
        labels: Object.keys(stats?.aulasPorLaboratorio || {}),
        datasets: [
            {
                label: 'Aulas por Laboratório',
                data: Object.values(stats?.aulasPorLaboratorio || {}),
                backgroundColor: Object.keys(stats?.aulasPorLaboratorio || {}).map((_, i) => getChartColor(i)),
            },
        ],
    };

    const aulasPorCursoChartData = {
        labels: Object.keys(stats?.aulasPorCurso || {}),
        datasets: [
            {
                label: 'Aulas por Curso',
                data: Object.values(stats?.aulasPorCurso || {}),
                backgroundColor: Object.keys(stats?.aulasPorCurso || {}).map((_, i) => getChartColor(i)),
            },
        ],
    };

    if (loading) return (<Container sx={{ textAlign: 'center', mt: 4 }}><CircularProgress /></Container>);
    if (error) return (<Container sx={{ mt: 4 }}><Alert severity="error">{error}</Alert></Container>);

    return (
        <Container maxWidth="xl">
            <Paper elevation={3} sx={{ p: 4, mt: 4 }}>
                <Typography variant="h4" gutterBottom>Análise de Estatísticas Anuais</Typography>

                <Box display="flex" alignItems="center" gap={2} mb={3}>
                    <FormControl size="small" sx={{ minWidth: 160 }}>
                        <InputLabel id="select-year-label">Ano</InputLabel>
                        <Select
                            labelId="select-year-label"
                            value={selectedYear}
                            label="Ano"
                            onChange={(e) => setSelectedYear(e.target.value)}
                        >
                            {YEARS.map(year => (
                                <MenuItem key={year} value={year}>{year}</MenuItem>
                            ))}
                        </Select>
                    </FormControl>

                    <Button
                        variant="outlined"
                        startIcon={gerandoExplicacao ? <CircularProgress size={16} /> : <AutoAwesomeIcon />}
                        onClick={handleGerarExplicacaoIA}
                        disabled={gerandoExplicacao || !stats}
                    >
                        Explicar Gráficos com IA
                    </Button>
                </Box>

                {explicacaoIA && (
                    <Alert severity="info" icon={<AutoAwesomeIcon />} sx={{ mb: 3, borderRadius: 2 }}>
                        {explicacaoIA}
                    </Alert>
                )}


                <Grid container spacing={3}>
                    <Grid item xs={12} sm={6} md={3}>
                        <Card elevation={1}>
                            <CardContent>
                                <Typography variant="h6" color="text.secondary" gutterBottom>Total de Aulas Aprovadas ({selectedYear})</Typography>
                                <Typography variant="h3" color="primary">{stats?.totalAulas || 0}</Typography>
                            </CardContent>
                        </Card>
                    </Grid>
                    {selectedYear === CURRENT_YEAR && (
                        <Grid item xs={12} sm={6} md={3}>
                            <Card elevation={1}>
                                <CardContent>
                                    <Typography variant="h6" color="text.secondary" gutterBottom>Total de Usuários Cadastrados</Typography>
                                    <Typography variant="h3" color="secondary">{stats?.totalUsers || 0}</Typography>
                                </CardContent>
                            </Card>
                        </Grid>
                    )}
                    
                    <Grid item xs={12}>
                        <Paper elevation={1} sx={{ p: 2 }}>
                            <Typography variant="h6" gutterBottom>Aulas Aprovadas por Mês</Typography>
                            <Bar data={aulasPorMesChartData} options={{ responsive: true, plugins: { legend: { position: 'top' } } }} />
                        </Paper>
                    </Grid>

                    <Grid item xs={12} md={6}>
                        <Paper elevation={1} sx={{ p: 2 }}>
                            <Typography variant="h6" gutterBottom>Distribuição por Laboratório</Typography>
                            <Pie data={aulasPorLaboratorioChartData} options={{ responsive: true, plugins: { legend: { position: 'right' } } }} />
                        </Paper>
                    </Grid>

                    <Grid item xs={12} md={6}>
                        <Paper elevation={1} sx={{ p: 2 }}>
                            <Typography variant="h6" gutterBottom>Distribuição por Curso</Typography>
                            <Pie data={aulasPorCursoChartData} options={{ responsive: true, plugins: { legend: { position: 'right' } } }} />
                        </Paper>
                    </Grid>
                </Grid>
            </Paper>
        </Container>
    );
}

export default AnaliseEstatisticas;
