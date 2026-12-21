import React, { useEffect, useState } from 'react';
import { Alert, Box } from '@mui/material';
import WifiOffIcon from '@mui/icons-material/WifiOff';

export default function OfflineBanner() {
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <Box className="no-print">
      <Alert severity="warning" icon={<WifiOffIcon fontSize="inherit" />} sx={{ borderRadius: 0, py: 0.25 }}>
        Sem conexão com a internet — o aplicativo abre, mas alterações e novos dados precisam de conexão.
      </Alert>
    </Box>
  );
}
