import session from 'express-session';
import {errorContract} from './httpErrors';
import connectPgSimple from 'connect-pg-simple';
import {createCipheriv, createDecipheriv, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {rateLimit} from 'express-rate-limit';
import helmet from 'helmet';
import type {Express, Request, Response} from 'express';

declare module 'express-session' {
  interface SessionData {
    tenant?: string;
    credential?: string;
    csrf?: string;
    issuedAt?: number;
    remembered?: boolean;
  }
}

export const requestContext = new AsyncLocalStorage<{tenant: string; users: any[]; statuses: Map<string, boolean>}>();
export const context = () => {
  const current = requestContext.getStore();
  if (!current) throw new Error('Contexto da requisição ausente');
  return current;
};

export function isSessionTenantMismatch(sessionTenant?: string, requestTenant?: string) {
  const current = String(sessionTenant ?? '').trim().toLowerCase();
  const next = String(requestTenant ?? '').trim().toLowerCase();
  return Boolean(current && next && current !== next);
}

export function installSecurity(app: Express, production: boolean) {
  app.use(errorContract);
  let logoutHandler: (credential:string)=>Promise<void> = async()=>{};
  let sessionEnded: (id:string)=>void = ()=>{};
  const secret = process.env.SESSION_SECRET || (production ? '' : randomBytes(48).toString('base64'));
  const key = process.env.SESSION_ENCRYPTION_KEY
    ? Buffer.from(process.env.SESSION_ENCRYPTION_KEY, 'base64') : (production ? Buffer.alloc(0) : randomBytes(32));
  if (secret.length < 32 || key.length !== 32) throw new Error('Configure SESSION_SECRET e SESSION_ENCRYPTION_KEY (32 bytes em Base64).');
  if (production && !process.env.SESSION_DB_URL) throw new Error('Configure SESSION_DB_URL para persistência segura das sessões.');
  const secure = production || process.env.LOCAL_HTTPS_ENABLED !== 'false';
  const pgStore = connectPgSimple(session);
  const sessionMiddleware = session({
    name: 'whacri.sid', secret, resave: false, saveUninitialized: false,
    store: process.env.SESSION_DB_URL ? new pgStore({conString: process.env.SESSION_DB_URL, tableName: 'whacri_session', createTableIfMissing: false}) : undefined,
    cookie: {httpOnly: true, sameSite: 'strict', secure, maxAge: 30 * 60 * 1000, path: '/'},
    rolling: true,
  });
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY.split(',').map(x => x.trim()));
  app.disable('x-powered-by');
  app.use(helmet({
    strictTransportSecurity: production ? undefined : false,
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: production ? {directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://connect.facebook.net'],
      styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'", 'https://graph.facebook.com'], frameSrc: ['https://www.facebook.com'],
      fontSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
    }} : false,
    referrerPolicy: {policy: 'no-referrer'},
  }));
  app.use(sessionMiddleware);
  app.use((req, res, next) => {
    const requestId = String(res.getHeader('X-Request-Id'));
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) res.setHeader('Cache-Control', 'no-store');
    // Paths can contain webhook secrets: log only the resource family, never URL/query/body/headers.
    res.on('finish', () => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) console.info(JSON.stringify({
        requestId, method: req.method, resource: req.path.split('/').slice(0, 3).join('/'),
        status: res.statusCode, tenant: req.session?.tenant || null,
      }));
    });
    const publicAccountRequest = req.path === '/api/auth/csrf'
      || req.path === '/api/client-errors'
      || /^\/api\/saas\/accounts\/(login|signup|forgot|resend|verify|reset)$/.test(req.path);
    if (req.session.issuedAt && Date.now() - req.session.issuedAt > (req.session.remembered ? 7 * 24 : 8) * 60 * 60 * 1000) {
      if (publicAccountRequest) {
        delete req.session.credential;
        delete req.session.tenant;
        delete req.session.issuedAt;
        delete req.session.remembered;
      } else {
      req.session.destroy(() => {});
      return res.status(401).json({error: 'Sua sessão expirou. Entre novamente.'});
      }
    }
    // The browser never selects backend credentials. Only the server-side session supplies them.
    delete req.headers.authorization;
    const tenant = String(req.headers['x-whacri-tenant'] || '').trim().toLowerCase();
    if (!publicAccountRequest && req.session.credential && !['/auth/login', '/api/auth/login', '/api/auth/logout', '/api/dev/empresas'].includes(req.path)) {
      if (isSessionTenantMismatch(req.session.tenant, tenant)) {
        delete req.session.credential;
        delete req.session.tenant;
        delete req.session.issuedAt;
        delete req.session.remembered;
        return res.status(403).json({error: 'A sessão pertence a outra empresa. Entre no ambiente correto.'});
      }
      try { req.headers.authorization = decrypt(req.session.credential); }
      catch { return res.status(401).json({error: 'Sua sessão expirou. Entre novamente.'}); }
      req.headers['x-whacri-tenant'] = req.session.tenant;
    }
    requestContext.run({tenant: req.session.tenant || tenant, users: [], statuses: new Map()}, next);
  });
  app.get('/api/auth/csrf', (req, res) => {
    req.session.csrf ||= randomBytes(32).toString('hex');
    res.json({csrfToken: req.session.csrf});
  });
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || /\/omnichannel\/webhooks\//.test(req.path)) return next();
    const supplied = Buffer.from(String(req.headers['x-csrf-token'] || ''));
    const expected = Buffer.from(req.session.csrf || '');
    if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.status(403).json({code: 'CSRF_INVALID', error: 'Atualize a página e tente novamente.'});
    }
    if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).json({error: 'Origem não permitida.'});
    next();
  });
  const limiter = () => rateLimit({windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    message: {error: 'Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.'}});
  app.use(['/auth/login', '/api/auth/login', '/api/dev/empresas'], limiter());
  app.post('/api/auth/logout', async (req, res) => {
    if (req.session.credential) {
      try { await logoutHandler(decrypt(req.session.credential)); }
      catch { console.warn('backend_logout_unavailable'); }
    }
    const endedId=req.sessionID;
    req.session.destroy(error => {
    if (error) return res.status(503).json({error: 'Não foi possível encerrar a sessão. Tente novamente.'});
    sessionEnded(endedId);
    res.clearCookie('whacri.sid', {path: '/', httpOnly: true, sameSite: 'strict', secure});
    res.status(204).end();
    });
  });

  function encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const content = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64');
  }
  function decrypt(value: string) {
    const bytes = Buffer.from(value, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
  }
  async function login(req: Request, credential: string, tenant: string, remember = false) {
    sessionEnded(req.sessionID);
    await new Promise<void>((resolve, reject) => req.session.regenerate(e => e ? reject(e) : resolve()));
    req.session.credential = encrypt(credential);
    req.session.tenant = tenant;
    req.session.issuedAt = Date.now();
    req.session.remembered = remember;
    req.session.cookie.maxAge = remember ? 7 * 24 * 60 * 60 * 1000 : 30 * 60 * 1000;
    req.session.csrf = randomBytes(32).toString('hex');
    await new Promise<void>((resolve, reject) => req.session.save(e => e ? reject(e) : resolve()));
  }
  return {login, sessionMiddleware,
    sessionCredential: (req:Request)=>req.session.credential?decrypt(req.session.credential):'',
    setSessionEndedHandler: (handler:typeof sessionEnded)=>{sessionEnded=handler;},
    setLogoutHandler: (handler:typeof logoutHandler)=>{logoutHandler=handler;}};
}
