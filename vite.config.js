import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';

// https://vitejs.dev/config/
export default defineConfig(({ command } ) => {
  const config = {
    base: '/',
    plugins: [
      react(),
    ],
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'mui-vendor': ['@mui/material', '@mui/icons-material', '@mui/x-date-pickers'],
            'supabase-vendor': ['@supabase/supabase-js'],
            'charts-vendor': ['chart.js', 'react-chartjs-2'],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
    }
  };

  // Adiciona o visualizer APENAS quando o comando é 'build'
  if (command === 'build') {
    config.plugins.push(
      visualizer({
        open: true, // Tenta abrir o relatório no navegador
        filename: 'dist/stats.html', // Caminho explícito para o arquivo de saída
        gzipSize: true,
        brotliSize: true,
      })
    );
  }

  return config;
});
