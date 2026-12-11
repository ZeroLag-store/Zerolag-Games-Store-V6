import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {registerSW} from 'virtual:pwa-register';

// Register PWA service worker with auto-update
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    console.log('[ZeroLag PWA] New update available, refreshing assets...');
    updateSW(true);
  },
  onOfflineReady() {
    console.log('[ZeroLag PWA] App ready for offline operation');
  },
  onRegisterError(error: unknown) {
    console.warn('[ZeroLag PWA] Service worker registration notice:', error);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
