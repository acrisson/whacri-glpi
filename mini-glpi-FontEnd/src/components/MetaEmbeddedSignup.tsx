import {UserFacingError} from '../utils/apiErrors';
import {userMessage} from '../utils/apiErrors';
import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, ShieldCheck } from 'lucide-react';
import type { MetaEmbeddedSignupConfig, MetaEmbeddedSignupResult } from '../types';

type Props = {
  getHeaders: (extra?: Record<string, string>) => Record<string, string>;
  onConnected: () => Promise<void>;
  onNotification: (message: string, type?: 'success' | 'error' | 'info') => void;
};

type FacebookLoginResponse = {
  authResponse?: { code?: string };
  status?: string;
};

type FacebookSdk = {
  init: (options: { appId: string; cookie: boolean; xfbml: boolean; version: string }) => void;
  login: (
    callback: (response: FacebookLoginResponse) => void,
    options: Record<string, unknown>
  ) => void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

let sdkPromise: Promise<FacebookSdk> | null = null;

const loadFacebookSdk = (config: MetaEmbeddedSignupConfig): Promise<FacebookSdk> => {
  if (window.FB) {
    window.FB.init({ appId: config.appId, cookie: true, xfbml: false, version: config.graphVersion });
    return Promise.resolve(window.FB);
  }
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new UserFacingError('A biblioteca da Meta demorou para carregar.')), 20000);
    window.fbAsyncInit = () => {
      if (!window.FB) {
        window.clearTimeout(timeout);
        reject(new UserFacingError('A Meta não disponibilizou o componente de conexão.'));
        return;
      }
      window.FB.init({ appId: config.appId, cookie: true, xfbml: false, version: config.graphVersion });
      window.clearTimeout(timeout);
      resolve(window.FB);
    };

    const existing = document.getElementById('facebook-jssdk');
    if (existing) return;
    const script = document.createElement('script');
    script.id = 'facebook-jssdk';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.src = 'https://connect.facebook.net/pt_BR/sdk.js';
    script.onerror = () => {
      window.clearTimeout(timeout);
      sdkPromise = null;
      reject(new UserFacingError('Não foi possível carregar a conexão segura da Meta.'));
    };
    document.body.appendChild(script);
  });
  return sdkPromise;
};

const isTrustedMetaOrigin = (origin: string) => {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:'
      && (parsed.hostname === 'facebook.com' || parsed.hostname.endsWith('.facebook.com'));
  } catch {
    return false;
  }
};

const runEmbeddedSignup = (
  sdk: FacebookSdk,
  config: MetaEmbeddedSignupConfig
): Promise<{ code: string; wabaId: string; phoneNumberId: string; businessId?: string }> => (
  new Promise((resolve, reject) => {
    let code = '';
    let session: { wabaId: string; phoneNumberId: string; businessId?: string } | null = null;
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', sessionListener);
      window.clearTimeout(timeout);
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };
    const finishIfReady = () => {
      if (settled || !code || !session) return;
      settled = true;
      cleanup();
      resolve({ code, ...session });
    };
    const sessionListener = (event: MessageEvent) => {
      if (!isTrustedMetaOrigin(event.origin)) return;
      try {
        const payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (payload?.type !== 'WA_EMBEDDED_SIGNUP') return;
        if (payload.event === 'FINISH') {
          const data = payload.data || {};
          const wabaId = String(data.waba_id || '').trim();
          const phoneNumberId = String(data.phone_number_id || '').trim();
          if (!wabaId || !phoneNumberId) {
            fail('A Meta concluiu o processo sem informar o WABA ou o número selecionado.');
            return;
          }
          session = {
            wabaId,
            phoneNumberId,
            businessId: String(data.business_id || '').trim() || undefined
          };
          finishIfReady();
        } else if (payload.event === 'CANCEL') {
          fail('A conexão com a Meta foi cancelada.');
        } else if (payload.event === 'ERROR') {
          fail(String(payload.data?.error_message || 'A Meta não concluiu a conexão.'));
        }
      } catch {
        // O SDK também envia mensagens que não pertencem ao Embedded Signup.
      }
    };
    const timeout = window.setTimeout(
      () => fail('O tempo para concluir a conexão com a Meta expirou.'),
      5 * 60 * 1000
    );

    window.addEventListener('message', sessionListener);
    const setup = config.solutionId ? { solutionID: config.solutionId } : {};
    sdk.login((response) => {
      const returnedCode = String(response.authResponse?.code || '').trim();
      if (!returnedCode) {
        fail('O acesso não foi autorizado na Meta.');
        return;
      }
      code = returnedCode;
      finishIfReady();
    }, {
      config_id: config.configurationId,
      response_type: 'code',
      override_default_response_type: true,
      extras: {
        setup,
        sessionInfoVersion: config.sessionInfoVersion || '3'
      }
    });
  })
);

export default function MetaEmbeddedSignup({ getHeaders, onConnected, onNotification }: Props) {
  const [config, setConfig] = useState<MetaEmbeddedSignupConfig | null>(null);
  const [pin, setPin] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/omnichannel/meta/embedded-signup/config', { headers: getHeaders() })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || data.error || 'Configuração da Meta indisponível.');
        setConfig(data as MetaEmbeddedSignupConfig);
      })
      .catch((error) => setConfigError(userMessage(error)));
  }, []);

  const connect = async () => {
    if (!config?.enabled) {
      onNotification('Configure o aplicativo Meta no servidor antes de conectar empresas.', 'error');
      return;
    }
    if (!/^\d{6}$/.test(pin)) {
      onNotification('Escolha um PIN de segurança com exatamente 6 números.', 'error');
      return;
    }

    setConnecting(true);
    try {
      const sdk = await loadFacebookSdk(config);
      const authorization = await runEmbeddedSignup(sdk, config);
      const response = await fetch('/api/omnichannel/meta/embedded-signup/complete', {
        method: 'POST',
        headers: getHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          code: authorization.code,
          wabaId: authorization.wabaId,
          phoneNumberId: authorization.phoneNumberId,
          businessId: authorization.businessId,
          registrationPin: pin
        })
      });
      const data = await response.json().catch(() => ({})) as Partial<MetaEmbeddedSignupResult> & { message?: string; error?: string };
      if (!response.ok) throw new Error(data.message || data.error || 'Não foi possível concluir o cadastro na Meta.');
      setPin('');
      await onConnected();
      onNotification(`WhatsApp ${data.displayPhoneNumber || ''} conectado e webhook ativado.`, 'success');
    } catch (error) {
      onNotification(userMessage(error), 'error');
    } finally {
      setConnecting(false);
    }
  };

  const configured = config?.enabled === true;

  return (
    <section className="bg-white border border-emerald-200 rounded-2xl p-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-3">
          <span className="p-3 rounded-2xl bg-emerald-100 text-emerald-700"><MessageCircle size={23} /></span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-black text-slate-950">Conectar WhatsApp com a Meta</h2>
              <span className="text-[10px] font-black px-2 py-1 rounded-full bg-emerald-100 text-emerald-700">RECOMENDADO</span>
            </div>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              A empresa entra na própria conta Meta, escolhe o número e autoriza a WHACRI. Tokens e identificadores são configurados automaticamente.
            </p>
            {!configured && config && (
              <p className="text-xs text-amber-700 mt-2">O administrador do servidor ainda precisa configurar META_APP_ID, META_APP_SECRET e META_CONFIGURATION_ID.</p>
            )}
            {configError && <p className="text-xs text-rose-600 mt-2">{configError}</p>}
          </div>
        </div>

        <div className="w-full lg:w-auto lg:min-w-[330px] space-y-2">
          <label htmlFor="meta-registration-pin" className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <ShieldCheck size={14} /> PIN de segurança do número
          </label>
          <div className="flex gap-2">
            <input
              id="meta-registration-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6 números"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
            />
            <button
              type="button"
              onClick={connect}
              disabled={!configured || connecting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1877F2] text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              {connecting ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
              {connecting ? 'Conectando...' : 'Continuar com a Meta'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">Anote esse PIN. Ele ativa a verificação em duas etapas do número.</p>
        </div>
      </div>
    </section>
  );
}
