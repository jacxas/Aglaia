import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import AuthGate from './components/AuthGate.tsx';
import './index.css';

const isExternalMetaMaskError = (message: string, source: string, stack: string): boolean => {
  const fromExtension =
    source.startsWith('chrome-extension://') || stack.includes('chrome-extension://');
  return fromExtension && message.includes('Failed to connect to MetaMask');
};

window.addEventListener(
  'error',
  (event) => {
    const stack = event.error instanceof Error && event.error.stack ? event.error.stack : '';
    if (isExternalMetaMaskError(event.message || '', event.filename || '', stack)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

window.addEventListener(
  'unhandledrejection',
  (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
    const stack = reason instanceof Error && reason.stack ? reason.stack : '';
    if (isExternalMetaMaskError(message, '', stack)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>
      <App />
    </AuthGate>
  </StrictMode>,
);
