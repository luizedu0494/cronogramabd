import React, { useState, useEffect } from 'react';
import { supabase } from '../../supabaseConfig';
import { userService } from '../../services/userService';
import { registrarWebPush, revogarWebPush } from '../../services/webPushService';
import {
    Container, Typography, Box, Paper, CircularProgress, Alert, Button, Grid,
    TextField, Snackbar, Avatar, Card, Divider, Switch, FormControlLabel, Stack
} from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import NotificationsIcon from '@mui/icons-material/Notifications';
import UploadImagem from '../../componentes/comuns/UploadImagem';

function ConfiguracoesPerfil() {
    const [userProfile, setUserProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [isEditMode, setIsEditMode] = useState(false);
    const [editedName, setEditedName] = useState('');
    const [photoURL, setPhotoURL] = useState('');
    const [openSnackbar, setOpenSnackbar] = useState(false);
    const [snackbarMessage, setSnackbarMessage] = useState('');
    const [snackbarSeverity, setSnackbarSeverity] = useState('success');

    const [pushAtivo, setPushAtivo] = useState(false);
    const [pushLoading, setPushLoading] = useState(false);
    const [pushAvisoBloqueio, setPushAvisoBloqueio] = useState('');

    const [receberInApp, setReceberInApp] = useState(true);
    const [receberPush, setReceberPush] = useState(true);
    const [silencioInicio, setSilencioInicio] = useState('');
    const [silencioFim, setSilencioFim] = useState('');
    const [tiposDesabilitados, setTiposDesabilitados] = useState([]);
    const [salvandoPrefs, setSalvandoPrefs] = useState(false);
    const [atalhosDesativados, setAtalhosDesativados] = useState(
        () => localStorage.getItem('cronolab_atalhos_desativados') === 'true'
    );

    useEffect(() => {
        const fetchProfileAndPushStatus = async () => {
            setLoading(true);
            try {
                const { data: { session } } = await supabase.auth.getSession();
                const userEmail = session?.user?.email;

                if (userEmail) {
                    const data = await userService.getUserProfile(userEmail);
                    if (data) {
                        setUserProfile(data);
                        setEditedName(data.name || '');
                        setPhotoURL(data.photo_url || data.photoURL || '');

                        if (data.uid) {
                            const { data: prefs } = await supabase
                                .from('preferencias_notificacao')
                                .select('receber_in_app, receber_push, silencio_inicio, silencio_fim, tipos_desabilitados')
                                .eq('user_uid', data.uid)
                                .maybeSingle();

                            if (prefs) {
                                setReceberInApp(prefs.receber_in_app ?? true);
                                setReceberPush(prefs.receber_push ?? true);
                                setSilencioInicio(prefs.silencio_inicio ? prefs.silencio_inicio.slice(0, 5) : '');
                                setSilencioFim(prefs.silencio_fim ? prefs.silencio_fim.slice(0, 5) : '');
                                setTiposDesabilitados(Array.isArray(prefs.tipos_desabilitados) ? prefs.tipos_desabilitados : []);
                            }
                        }
                    } else {
                        setError("Perfil não encontrado no banco de dados.");
                    }
                } else {
                    setError("Sessão do usuário não identificada.");
                }

                if ('Notification' in window && Notification.permission === 'granted') {
                    if ('serviceWorker' in navigator && 'PushManager' in window) {
                        const reg = await navigator.serviceWorker.getRegistration('/sw.js') || await navigator.serviceWorker.getRegistration();
                        const sub = reg ? await reg.pushManager.getSubscription() : null;
                        setPushAtivo(Boolean(sub));
                    } else {
                        setPushAtivo(true);
                    }
                }
            } catch (err) {
                console.error("Erro ao carregar perfil:", err);
                setError("Erro ao carregar perfil.");
            } finally {
                setLoading(false);
            }
        };
        fetchProfileAndPushStatus();
    }, []);

    const handleSaveProfile = async () => {
        setLoading(true);
        try {
            if (userProfile?.email) {
                const { error } = await supabase
                    .from('users')
                    .update({
                        name: editedName,
                        photo_url: photoURL
                    })
                    .eq('email', userProfile.email);

                if (error) throw error;

                const updated = { ...userProfile, name: editedName, photo_url: photoURL };
                setUserProfile(updated);

                setSnackbarMessage('Perfil atualizado com sucesso!');
                setSnackbarSeverity('success');
                setOpenSnackbar(true);
                setIsEditMode(false);
            }
        } catch (err) {
            console.error("Erro ao salvar perfil:", err);
            setSnackbarMessage(`Erro ao salvar perfil: ${err.message}`);
            setSnackbarSeverity("error");
            setOpenSnackbar(true);
        } finally {
            setLoading(false);
        }
    };

    const handleUploadFotoSucesso = async (url) => {
        setPhotoURL(url);
        try {
            if (userProfile?.email) {
                await supabase
                    .from('users')
                    .update({ photo_url: url })
                    .eq('email', userProfile.email);

                const updated = { ...userProfile, photo_url: url };
                setUserProfile(updated);

                setSnackbarMessage('Foto de perfil atualizada com sucesso!');
                setSnackbarSeverity('success');
                setOpenSnackbar(true);
            }
        } catch (err) {
            console.error('Erro ao atualizar foto de perfil:', err);
        }
    };

    const handleTogglePush = async () => {
        setPushLoading(true);
        try {
            if (pushAtivo) {
                if (userProfile?.uid) {
                    await revogarWebPush(userProfile.uid);
                }
                setPushAtivo(false);
                setPushAvisoBloqueio('');
                setSnackbarMessage('Notificações Push do navegador desativadas.');
                setSnackbarSeverity('info');
            } else {
                if (!('Notification' in window)) {
                    setSnackbarMessage('Notificações não são suportadas neste navegador.');
                    setSnackbarSeverity('warning');
                    setOpenSnackbar(true);
                    return;
                }

                if (!userProfile?.uid) {
                    setSnackbarMessage('Usuário não identificado para registrar notificações Push.');
                    setSnackbarSeverity('error');
                    setOpenSnackbar(true);
                    return;
                }

                const resultado = await registrarWebPush(userProfile.uid);
                if (resultado.sucesso) {
                    setPushAtivo(true);
                    setPushAvisoBloqueio('');
                    setSnackbarMessage('✅ Notificações Push ativadas e registradas neste navegador!');
                    setSnackbarSeverity('success');

                    try {
                        new Notification('🔔 CronoLab Notificações Ativas', {
                            body: 'Você receberá alertas instantâneos diretamente no seu computador ou dispositivo!',
                            icon: '/logo192.png'
                        });
                    } catch (e) { }
                } else if (resultado.permissaoConcedida) {
                    setPushAtivo(true);
                    setPushAvisoBloqueio(
                        resultado.mensagem ||
                        'Push em segundo plano indisponível. Desative bloqueadores de anúncios (AdBlock/uBlock), evite aba anônima e, no Brave, ative os serviços do Google para push.'
                    );
                    setSnackbarMessage('Notificações com o site aberto ativadas! Veja o aviso sobre bloqueadores para Push em segundo plano.');
                    setSnackbarSeverity('warning');
                } else {
                    setPushAvisoBloqueio(resultado.mensagem || '');
                    setSnackbarMessage(resultado.mensagem || 'Permissão de notificação negada no navegador.');
                    setSnackbarSeverity('warning');
                }
            }
            setOpenSnackbar(true);
        } catch (err) {
            console.error('Erro ao alterar Notificações:', err);
        } finally {
            setPushLoading(false);
        }
    };

    const toggleGrupoTipos = (tiposGrupo) => {
        setTiposDesabilitados((prev) => {
            const todosDesabilitados = tiposGrupo.every((t) => prev.includes(t));
            if (todosDesabilitados) {
                return prev.filter((t) => !tiposGrupo.includes(t));
            }
            return Array.from(new Set([...prev, ...tiposGrupo]));
        });
    };

    const handleSalvarPreferencias = async () => {
        if (!userProfile?.uid) return;
        setSalvandoPrefs(true);
        try {
            const { error: prefError } = await supabase
                .from('preferencias_notificacao')
                .upsert(
                    {
                        user_uid: userProfile.uid,
                        receber_in_app: receberInApp,
                        receber_push: receberPush,
                        silencio_inicio: silencioInicio || null,
                        silencio_fim: silencioFim || null,
                        tipos_desabilitados: tiposDesabilitados,
                        updated_at: new Date().toISOString(),
                    },
                    { onConflict: 'user_uid' }
                );

            if (prefError) throw prefError;

            setSnackbarMessage('Preferências de notificação salvas com sucesso!');
            setSnackbarSeverity('success');
            setOpenSnackbar(true);
        } catch (err) {
            console.error('Erro ao salvar preferências:', err);
            setSnackbarMessage(`Erro ao salvar preferências: ${err.message}`);
            setSnackbarSeverity('error');
            setOpenSnackbar(true);
        } finally {
            setSalvandoPrefs(false);
        }
    };

    const handleCloseSnackbar = (event, reason) => { if (reason === 'clickaway') return; setOpenSnackbar(false); };

    if (loading) return <Container sx={{ textAlign: 'center', mt: 4 }}><CircularProgress /></Container>;
    if (error) return <Container sx={{ mt: 4 }}><Alert severity="error">{error}</Alert></Container>;
    if (!userProfile) return null;

    return (
        <Container maxWidth="md">
            <Paper elevation={3} sx={{ p: 4, mt: 4, mb: 4 }}>
                <Typography variant="h5" gutterBottom align="center" sx={{ mb: 3 }}>Configurações do Perfil</Typography>

                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mb: 3, gap: 2 }}>
                    <Avatar
                        src={photoURL}
                        imgProps={{ referrerPolicy: 'no-referrer', crossOrigin: 'anonymous' }}
                        sx={{ width: 100, height: 100 }}
                    />
                    <UploadImagem
                        onUploadSucesso={handleUploadFotoSucesso}
                        pasta="cronolab/avatars"
                        rotulo="Alterar Foto de Perfil"
                    />
                </Box>

                <Grid container spacing={3}>
                    <Grid item xs={12}>
                        <TextField fullWidth label="Nome" value={editedName} onChange={(e) => setEditedName(e.target.value)} disabled={!isEditMode} />
                    </Grid>
                    <Grid item xs={12} sm={6}><TextField fullWidth label="Email" value={userProfile.email} disabled /></Grid>
                    <Grid item xs={12} sm={6}><TextField fullWidth label="Cargo" value={userProfile.role || 'Pendente'} disabled /></Grid>


                    <Grid item xs={12}>
                        <Divider sx={{ my: 1 }} />
                        <Typography variant="h6" sx={{ mt: 2, mb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                            <NotificationsIcon color="action" /> Notificações do Navegador / Área de Trabalho
                        </Typography>
                        <Alert severity={pushAvisoBloqueio ? "warning" : (pushAtivo ? "success" : "info")} sx={{ mb: 2 }}>
                            {pushAvisoBloqueio ? (
                                <>
                                    <strong>Alertas com o site aberto estão ativos</strong>, mas o Push em segundo plano falhou.
                                    <br />
                                    {pushAvisoBloqueio}
                                </>
                            ) : pushAtivo ? (
                                "✅ Notificações Push estão ativas neste navegador. Você receberá alertas em tempo real."
                            ) : (
                                <>
                                    Ative as notificações para receber alertas em tempo real sobre propostas, aprovações e trocas.
                                    <br />
                                    <strong>Dica:</strong> se ocorrer erro ao ativar, desative bloqueadores de anúncios (AdBlock/uBlock), evite aba anônima e, no Brave, ative <em>Serviços do Google para mensagens push</em> em Privacidade.
                                </>
                            )}
                        </Alert>
                        <Button
                            variant={pushAtivo ? "outlined" : "contained"}
                            color={pushAtivo ? "warning" : "primary"}
                            startIcon={pushLoading ? <CircularProgress size={20} color="inherit" /> : <NotificationsIcon />}
                            onClick={handleTogglePush}
                            disabled={pushLoading}
                            fullWidth
                        >
                            {pushLoading
                                ? 'Processando...'
                                : pushAtivo
                                    ? 'Desativar Notificações do Navegador'
                                    : 'Ativar Notificações do Navegador (Sem necessidade de Push Externo)'
                            }
                        </Button>
                    </Grid>

                    {/* PREFERÊNCIAS DE NOTIFICAÇÃO E HORÁRIO SILENCIOSO */}
                    <Grid item xs={12}>
                        <Divider sx={{ my: 1 }} />
                        <Typography variant="h6" sx={{ mt: 2, mb: 1 }}>
                            ⚙️ Preferências & Horário Silencioso
                        </Typography>
                        <Card variant="outlined" sx={{ p: 2.5, bgcolor: 'background.paper', borderRadius: 2 }}>
                            <Typography variant="body2" color="text.secondary" paragraph>
                                Escolha por quais canais, quais eventos e em quais horários você deseja receber alertas (avisos urgentes e desativação de laboratórios sempre são entregues).
                            </Typography>

                            <Stack spacing={1} sx={{ mb: 2.5 }}>
                                <FormControlLabel
                                    control={
                                        <Switch
                                            checked={receberInApp}
                                            onChange={(e) => setReceberInApp(e.target.checked)}
                                        />
                                    }
                                    label="Receber notificações no painel do site (sininho)"
                                />
                                <FormControlLabel
                                    control={
                                        <Switch
                                            checked={receberPush}
                                            onChange={(e) => setReceberPush(e.target.checked)}
                                        />
                                    }
                                    label="Receber notificações Push no navegador / celular"
                                />
                                <FormControlLabel
                                    control={
                                        <Switch
                                            checked={atalhosDesativados}
                                            onChange={(e) => {
                                                const v = e.target.checked;
                                                setAtalhosDesativados(v);
                                                localStorage.setItem('cronolab_atalhos_desativados', String(v));
                                            }}
                                        />
                                    }
                                    label="Desativar atalhos de teclado de 1 tecla (acessibilidade)"
                                />
                            </Stack>

                            <Typography variant="subtitle2" sx={{ mb: 1 }}>
                                Categorias de alerta
                            </Typography>
                            <Stack direction={{ xs: 'column', sm: 'row' }} flexWrap="wrap" gap={1} sx={{ mb: 2.5 }}>
                                {[
                                    { label: 'Aulas (criação/edição/exclusão)', tipos: ['aula_adicionada', 'aula_editada', 'aula_excluida'] },
                                    { label: 'Propostas e Aprovações', tipos: ['aprovacao_proposta'] },
                                    { label: 'Manutenção e Eventos', tipos: ['evento_manutencao'] },
                                    { label: 'Avisos Gerais', tipos: ['aviso_normal', 'aviso_importante'] },
                                ].map((grupo) => {
                                    const ativo = !grupo.tipos.every((t) => tiposDesabilitados.includes(t));
                                    return (
                                        <FormControlLabel
                                            key={grupo.label}
                                            control={
                                                <Switch
                                                    size="small"
                                                    checked={ativo}
                                                    onChange={() => toggleGrupoTipos(grupo.tipos)}
                                                />
                                            }
                                            label={grupo.label}
                                        />
                                    );
                                })}
                            </Stack>

                            <Grid container spacing={2}>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        label="Início do Horário Silencioso"
                                        type="time"
                                        value={silencioInicio}
                                        onChange={(e) => setSilencioInicio(e.target.value)}
                                        fullWidth
                                        InputLabelProps={{ shrink: true }}
                                        inputProps={{ step: 300 }}
                                        helperText="Ex: Notificações Push pausadas às 22:00"
                                    />
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                    <TextField
                                        label="Fim do Horário Silencioso"
                                        type="time"
                                        value={silencioFim}
                                        onChange={(e) => setSilencioFim(e.target.value)}
                                        fullWidth
                                        InputLabelProps={{ shrink: true }}
                                        inputProps={{ step: 300 }}
                                        helperText="Ex: Notificações Push retomadas às 07:00"
                                    />
                                </Grid>
                            </Grid>

                            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
                                <Button
                                    variant="contained"
                                    onClick={handleSalvarPreferencias}
                                    disabled={salvandoPrefs}
                                >
                                    {salvandoPrefs ? 'Salvando...' : 'Salvar Preferências'}
                                </Button>
                            </Box>
                        </Card>
                    </Grid>

                    {isEditMode ? (
                        <Grid item xs={12} sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end', mt: 2 }}>
                            <Button variant="outlined" onClick={() => setIsEditMode(false)}>Cancelar</Button>
                            <Button variant="contained" onClick={handleSaveProfile} disabled={loading}>Salvar</Button>
                        </Grid>
                    ) : (
                        <Grid item xs={12} sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
                            <Button variant="contained" startIcon={<EditIcon />} onClick={() => setIsEditMode(true)}>Editar Perfil</Button>
                        </Grid>
                    )}
                </Grid>
            </Paper>
            <Snackbar open={openSnackbar} autoHideDuration={6000} onClose={handleCloseSnackbar}>
                <Alert onClose={handleCloseSnackbar} severity={snackbarSeverity}>{snackbarMessage}</Alert>
            </Snackbar>
        </Container>
    );
}

export default ConfiguracoesPerfil;
