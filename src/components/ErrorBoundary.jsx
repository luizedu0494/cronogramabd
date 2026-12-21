import React from 'react';
import { Container, Paper, Typography, Button, Stack, Box } from '@mui/material';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.stack || error?.message || String(error || 'Erro desconhecido'),
    };
  }

  componentDidCatch(error, info) {
    console.error('Erro capturado pelo ErrorBoundary:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <Container maxWidth="sm" sx={{ py: 8 }}>
        <Paper elevation={3} sx={{ p: 4, borderRadius: 3, textAlign: 'center' }}>
          <Typography variant="h5" fontWeight={700} color="error" gutterBottom>
            Algo deu errado
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Ocorreu um erro inesperado ao exibir esta tela. Você pode recarregar a página ou copiar os detalhes para enviar ao suporte.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center">
            <Button variant="contained" onClick={() => window.location.reload()}>
              Recarregar Página
            </Button>
            <Button
              variant="outlined"
              onClick={() => {
                navigator.clipboard?.writeText(this.state.errorMessage).catch(() => {});
              }}
            >
              Copiar Detalhes do Erro
            </Button>
          </Stack>
          <Box
            component="pre"
            sx={{
              mt: 3,
              p: 1.5,
              borderRadius: 1.5,
              bgcolor: 'action.hover',
              fontSize: '0.72rem',
              textAlign: 'left',
              overflowX: 'auto',
              maxHeight: 140,
            }}
          >
            {this.state.errorMessage.slice(0, 500)}
          </Box>
        </Paper>
      </Container>
    );
  }
}
