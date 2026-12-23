import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onRegisterError(error) {
        console.warn('Service worker registration skipped:', error);
      },
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(
          registrations
            .filter((reg) => {
              const url = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
              return url.includes('dev-sw.js');
            })
            .map((reg) => reg.unregister()),
        ),
      )
      .catch(() => {})
      .finally(() => {
        navigator.serviceWorker.register('/sw-push.js', { scope: '/' }).catch((error) => {
          console.warn('Service worker registration skipped:', error);
        });
      });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
