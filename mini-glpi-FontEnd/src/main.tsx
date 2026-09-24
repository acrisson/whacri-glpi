import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import Provisionamento from './components/Provisionamento';
import SaasPages from './components/SaasPages';
import {ErrorBoundary} from './components/ui';
import {ApiFeedback} from './components/ApiFeedback';
import '@fontsource-variable/inter';
import './index.css';
import './saas.css';
import {installSecureFetch} from './utils/secureFetch';
import {installUnexpectedErrors} from './utils/clientErrors';
installSecureFetch();
installUnexpectedErrors();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ApiFeedback />
    <ErrorBoundary>
    {window.location.pathname.replace(/\/+$/, '') === '/dev/empresas' ? <Provisionamento /> : /^\/(login|cadastro|planos|ambientes|seguranca|plataforma|recuperar-senha|redefinir-senha|verificar-email)\/?$/.test(window.location.pathname) ? <SaasPages/> : <App />}
    </ErrorBoundary>
  </StrictMode>,
);

window.requestAnimationFrame(() => {
  window.requestAnimationFrame(() => {
    document.getElementById('app-first-paint')?.remove();
  });
});
