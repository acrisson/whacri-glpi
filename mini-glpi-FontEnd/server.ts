
import 'dotenv/config';
import {httpErrorHandler,installAsyncErrors} from './httpErrors';
import {installSecurity, context} from './security';
import {installSaas} from './saas';
import express from 'express';
import {rateLimit} from 'express-rate-limit';
import path from 'path';
import os from 'os';
import { promises as fs } from 'fs';
import { createHash } from 'crypto';
import { createServer as createHttpServer } from 'http';
import { createServer as createHttpsServer } from 'https';
import { Duplex } from 'stream';
import nodemailer from 'nodemailer';
import selfsigned from 'selfsigned';
import type {
  ComputadorOcs, 
  Usuario, 
  CentroCusto, 
  Equipamento, 
  Chamado, 
  DashboardData 
} from './src/types';

// 

async function startServer() {
  const app = express();
  installAsyncErrors(app);
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '127.0.0.1';
  const BODY_LIMIT = process.env.API_BODY_LIMIT || '16mb';
  const IS_PRODUCTION = process.env.NODE_ENV === 'production';
  const LOCAL_HTTPS_ENABLED = !IS_PRODUCTION
    && String(process.env.LOCAL_HTTPS_ENABLED ?? 'true').toLowerCase() !== 'false';
  const SERVER_PROTOCOL = LOCAL_HTTPS_ENABLED ? 'https' : 'http';
  const WEBSOCKET_PROTOCOL = LOCAL_HTTPS_ENABLED ? 'wss' : 'ws';

  const loadLocalHttpsCredentials = async () => {
    const certificateDirectory = path.join(process.cwd(), '.local-ssl');
    const keyPath = path.join(certificateDirectory, 'localhost-key.pem');
    const certificatePath = path.join(certificateDirectory, 'localhost-cert.pem');

    try {
      const [key, cert] = await Promise.all([
        fs.readFile(keyPath),
        fs.readFile(certificatePath)
      ]);
      return { key, cert };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    const generated = await selfsigned.generate([
      { name: 'commonName', value: 'localhost' }
    ], {
      algorithm: 'sha256',
      extensions: [
        { name: 'basicConstraints', cA: false },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
        { name: 'extKeyUsage', serverAuth: true },
        {
          name: 'subjectAltName',
          altNames: [
            { type: 2, value: 'localhost' },
            { type: 7, ip: '127.0.0.1' },
            { type: 7, ip: '::1' }
          ]
        }
      ]
    });

    await fs.mkdir(certificateDirectory, { recursive: true });
    await Promise.all([
      fs.writeFile(keyPath, generated.private, { encoding: 'utf8', mode: 0o600 }),
      fs.writeFile(certificatePath, generated.cert, 'utf8')
    ]);

    return { key: generated.private, cert: generated.cert };
  };

  const httpServer = LOCAL_HTTPS_ENABLED
    ? createHttpsServer(await loadLocalHttpsCredentials(), app)
    : createHttpServer(app);

  // Middleware
  const security = installSecurity(app, IS_PRODUCTION);
  app.use(express.json({
    limit: BODY_LIMIT,
    verify: (req, _res, buffer) => {
      // A Meta assina os bytes exatos do JSON. Preservar o corpo original evita
      // invalidar X-Hub-Signature-256 ao encaminhar o webhook ao Spring Boot.
      (req as express.Request & { rawBody?: string }).rawBody = buffer.toString('utf8');
    }
  }));
  app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));
  app.post('/api/client-errors',rateLimit({windowMs:60000,limit:30,standardHeaders:'draft-8',legacyHeaders:false}), (req,res)=>{
    const reference=String(req.body?.reference||'');
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reference))return res.status(400).json({error:'Referência inválida.'});
    const name=String(req.body?.name||'Error').replace(/[^\w.-]/g,'').slice(0,80);
    const stack=String(req.body?.stack||'').slice(0,8000).replace(/https?:\/\/[^\s)]+/g,url=>url.split(/[?#]/)[0]);
    console.error(JSON.stringify({event:'client_error',supportId:'ERRO-'+reference,requestId:res.getHeader('X-Request-Id'),name,stack}));
    return res.status(202).json({success:true,supportId:'ERRO-'+reference});
  });

  // Consultas  API de registro 


  
  const SPRING_BOOT_URL = process.env.SPRING_BOOT_URL || 'http://127.0.0.1:8082';
  installSaas(app, SPRING_BOOT_URL, security);
  const ALLOW_CUSTOM_BACKEND_URL = String(process.env.ALLOW_CUSTOM_BACKEND_URL ?? 'false').toLowerCase() === 'true';
  const APP_DIST_DIR = String(process.env.APP_DIST_DIR || path.join(process.cwd(), 'dist'));
  const APP_DOWNLOAD_DIR = String(process.env.APP_DOWNLOAD_DIR || path.join(os.homedir(), 'Downloads'));
  const CLIENT_UPDATE_DIR = String(process.env.CLIENT_UPDATE_DIR || '').trim();
  const WORKFLOW_BACKEND_ENABLED = String(process.env.WORKFLOW_BACKEND_ENABLED ?? 'false').toLowerCase() === 'true';
  const readLocalBackendSetting = async (key: string) => {
    if (IS_PRODUCTION) return '';
    try {
      const source = await fs.readFile(path.resolve(process.cwd(), '..', 'Back-glpi', '.env.properties'), 'utf8');
      const line = source.split(/\r?\n/).find(item => item.trimStart().startsWith(`${key}=`));
      return line ? line.slice(line.indexOf('=') + 1).trim() : '';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn(`[Config] Nao foi possivel ler ${key} da configuracao local do backend.`);
      }
      return '';
    }
  };
  // In the monorepo development setup both servers must share this secret.
  // Production still requires the value to be injected explicitly.
  const WORKFLOW_INTERNAL_KEY = String(
    process.env.WORKFLOW_INTERNAL_KEY || await readLocalBackendSetting('WORKFLOW_INTERNAL_KEY')
  ).trim();
  const SMTP_ENABLED = String(process.env.SMTP_ENABLED ?? process.env.WORKFLOW_MAIL_ENABLED ?? 'false').toLowerCase() === 'true';
  const SMTP_HOST = String(process.env.SMTP_HOST ?? '').trim();
  const SMTP_PORT = Number(process.env.SMTP_PORT ?? 587);
  const SMTP_SECURE = String(process.env.SMTP_SECURE ?? 'false').toLowerCase() === 'true';
  const SMTP_USER = String(process.env.SMTP_USER ?? process.env.SMTP_USERNAME ?? '').trim();
  const configuredSmtpPassword = String(process.env.SMTP_PASSWORD ?? '');
  const SMTP_PASSWORD = SMTP_HOST === 'smtp.gmail.com'
    ? configuredSmtpPassword.replace(/\s+/g, '')
    : configuredSmtpPassword;
  const SMTP_FROM = String(process.env.SMTP_FROM ?? SMTP_USER).trim();
  const APP_PUBLIC_URL = String(process.env.APP_PUBLIC_URL ?? `${SERVER_PROTOCOL}://localhost:${PORT}`).replace(/\/+$/, '');
  const smtpTransport = SMTP_ENABLED && SMTP_HOST && SMTP_FROM
    ? nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_SECURE,
        auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
      })
    : null;
  const offlineUrls = new Map<string, number>();


  // Identity is request-local and revalidated against Spring on every request.
  const authenticatedUsersByToken = {
    get: (_token: string) => (context() as any).authenticatedUser,
    set: (_token: string, user: any) => { (context() as any).authenticatedUser = user; },
    delete: (_token: string) => { delete (context() as any).authenticatedUser; },
  };
  const realtimeClients = new Set<Duplex>();
  security.setSessionEndedHandler(id=>{
    for(const client of realtimeClients) if((client as any).sessionId===id) client.destroy();
  });

  const resolveSpringBootUrl = (req: express.Request) => {
    const customUrl = String(req.headers['x-spring-boot-url'] ?? '').trim();
    return SPRING_BOOT_URL;
  };

  app.get('/health', (_req, res) => {
    res.json({ status: 'UP' });
  });

  const getLanAddresses = () => Object.values(os.networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address);

  app.get('/api/server-info', (_req, res) => {
    if (!_req.session.credential) return res.status(401).json({error: 'Entre para consultar a instalação.'});
    const addresses = getLanAddresses();
    res.json({
      name: os.hostname(),
      port: PORT,
      addresses,
      urls: addresses.map((address) => `${SERVER_PROTOCOL}://${address}:${PORT}`),
      publicUrl: APP_PUBLIC_URL
    });
  });

  app.get('/api/client-update/manifest', async (_req, res) => {
    if (!CLIENT_UPDATE_DIR) {
      return res.status(404).json({ error: 'Nenhuma atualizacao do aplicativo cliente foi publicada.' });
    }

    try {
      const manifestPath = path.join(CLIENT_UPDATE_DIR, 'manifest.json');
      const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
      const fileName = path.basename(String(manifest?.fileName ?? ''));
      if (!manifest?.version || !fileName || !(await fs.stat(path.join(CLIENT_UPDATE_DIR, fileName))).isFile()) {
        return res.status(404).json({ error: 'O pacote de atualizacao do cliente esta incompleto.' });
      }
      return res.json({
        version: String(manifest.version),
        fileName,
        sha256: String(manifest.sha256 ?? ''),
        downloadUrl: '/api/client-update/download'
      });
    } catch {
      return res.status(404).json({ error: 'Nenhuma atualizacao do aplicativo cliente foi publicada.' });
    }
  });

  app.get('/api/client-update/download', async (_req, res) => {
    if (!CLIENT_UPDATE_DIR) {
      return res.status(404).json({ error: 'Nenhuma atualizacao do aplicativo cliente foi publicada.' });
    }

    try {
      const manifest = JSON.parse(await fs.readFile(path.join(CLIENT_UPDATE_DIR, 'manifest.json'), 'utf-8'));
      const fileName = path.basename(String(manifest?.fileName ?? ''));
      const installerPath = path.join(CLIENT_UPDATE_DIR, fileName);
      if (!fileName || !(await fs.stat(installerPath)).isFile()) {
        return res.status(404).json({ error: 'Instalador do cliente nao encontrado.' });
      }
      return res.download(installerPath, fileName);
    } catch {
      return res.status(404).json({ error: 'Instalador do cliente nao encontrado.' });
    }
  });

  app.post('/api/desktop/save-pdf', async (req, res) => {
    if (!req.session.credential) return res.status(401).json({error: 'Entre para salvar o documento.'});
    const remoteAddress = String(req.socket.remoteAddress ?? '').toLowerCase();
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress)) {
      return res.status(403).json({ error: 'O salvamento direto esta disponivel apenas no computador servidor.' });
    }

    const requestedName = path.basename(String(req.body?.fileName ?? 'relatorio.pdf')).trim();
    const safeStem = requestedName
      .replace(/\.pdf$/i, '')
      .replace(/[^a-zA-Z0-9._ -]+/g, '-')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 120) || 'relatorio';
    const encoded = String(req.body?.contentBase64 ?? '').replace(/^data:application\/pdf;base64,/i, '');

    if (!encoded || encoded.length > 80_000_000) {
      return res.status(400).json({ error: 'O conteudo do PDF esta vazio ou excede o limite permitido.' });
    }

    let content: Buffer;
    try {
      content = Buffer.from(encoded, 'base64');
    } catch {
      return res.status(400).json({ error: 'O conteudo recebido nao e um PDF valido.' });
    }

    if (content.length < 5 || content.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return res.status(400).json({ error: 'O arquivo gerado nao possui um formato PDF valido.' });
    }

    try {
      await fs.mkdir(APP_DOWNLOAD_DIR, { recursive: true });
      for (let suffix = 0; suffix < 1000; suffix += 1) {
        const fileName = suffix === 0 ? `${safeStem}.pdf` : `${safeStem} (${suffix}).pdf`;
        const destination = path.join(APP_DOWNLOAD_DIR, fileName);
        try {
          await fs.writeFile(destination, content, { flag: 'wx' });
          return res.status(201).json({ fileName, path: destination });
        } catch (error: any) {
          if (error?.code !== 'EEXIST') throw error;
        }
      }
      return res.status(409).json({ error: 'Existem muitos arquivos com o mesmo nome na pasta Downloads.' });
    } catch (error) {
      console.error('pdf_save_failed', {supportId:res.getHeader('X-Support-Id')}, error);
      return res.status(500).json({ error: 'Nao foi possivel gravar o PDF na pasta Downloads do Windows.' });
    }
  });

  const normalizeUserRole = (value: any) => {
    const roleText = String(value?.role ?? value?.perfil ?? value?.cargo ?? value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();

    if (roleText.includes('ADMIN')) return 'ADMIN';
    if (roleText.includes('TECNICO')) return 'TECNICO';
    return 'USUARIO';
  };

  const normalizeUsuarioAtivo = (usuario: any): boolean => {
    const value = usuario?.ativo
      ?? usuario?.active
      ?? usuario?.enabled
      ?? usuario?.habilitado
      ?? usuario?.status
      ?? usuario?.situacao
      ?? usuario?.estado;

    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'number') {
      return value !== 0;
    }

    const text = String(value ?? '').trim().toUpperCase();
    if (!text) {
      return true;
    }

    if (['FALSE', '0', 'NAO', 'NÃO', 'NO', 'INATIVO', 'INATIVA', 'DESATIVADO', 'DESATIVADA', 'DISABLED', 'BLOQUEADO', 'BLOQUEADA'].includes(text)) {
      return false;
    }

    return true;
  };

  const getUsuarioStatusKeys = (usuario: any) => {
    const keys: string[] = [];
    const id = Number(usuario?.id ?? 0);
    const email = String(usuario?.email ?? '').trim().toLowerCase();

    if (id > 0) {
      keys.push(`id:${id}`);
    }

    if (email) {
      keys.push(`email:${email}`);
    }

    return keys;
  };

  const getUsuarioStatusOverride = (usuario: any) => {
    for (const key of getUsuarioStatusKeys(usuario)) {
      if (context().statuses.has(key)) {
        return context().statuses.get(key);
      }
    }

    return undefined;
  };

  const setUsuarioStatusOverride = (usuario: any, ativo: boolean) => {
    for (const key of getUsuarioStatusKeys(usuario)) {
      context().statuses.set(key, ativo);
    }
  };

  const withUsuarioStatus = (usuario: any) => {
    if (!usuario || typeof usuario !== 'object' || Array.isArray(usuario)) {
      return usuario;
    }

    const override = getUsuarioStatusOverride(usuario);
    const ativo = override ?? normalizeUsuarioAtivo(usuario);
    const safeUsuario = { ...usuario };
    delete safeUsuario.senha;
    delete safeUsuario.password;

    return {
      ...safeUsuario,
      ativo,
      active: ativo,
      enabled: ativo,
      habilitado: ativo,
      status: ativo ? 'ATIVO' : 'INATIVO',
      situacao: ativo ? 'ATIVO' : 'INATIVO'
    };
  };

  const withUsuariosStatus = (usuarios: any[]) => usuarios.map(withUsuarioStatus);

  const stripSensitiveUsuarioFields = (usuario: any) => {
    if (!usuario || typeof usuario !== 'object' || Array.isArray(usuario)) {
      return usuario;
    }

    const safeUsuario = { ...usuario };
    delete safeUsuario.senha;
    delete safeUsuario.password;
    return safeUsuario;
  };

  const withSanitizedChamado = (chamado: any) => {
    if (!chamado || typeof chamado !== 'object' || Array.isArray(chamado)) {
      return chamado;
    }

    return {
      ...chamado,
      usuario: stripSensitiveUsuarioFields(chamado.usuario),
      solicitante: stripSensitiveUsuarioFields(chamado.solicitante),
      usuarioSolicitante: stripSensitiveUsuarioFields(chamado.usuarioSolicitante),
      tecnicoResponsavel: stripSensitiveUsuarioFields(chamado.tecnicoResponsavel)
    };
  };

  const withSanitizedChamados = (data: any) => Array.isArray(data)
    ? data.map(withSanitizedChamado)
    : withSanitizedChamado(data);

  const encodeWebSocketFrame = (message: string) => {
    const payload = Buffer.from(message);

    if (payload.length < 126) {
      return Buffer.concat([Buffer.from([0x81, payload.length]), payload]);
    }

    if (payload.length <= 65535) {
      const header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(payload.length, 2);
      return Buffer.concat([header, payload]);
    }

    const header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
    return Buffer.concat([header, payload]);
  };

  const sendRealtimeMessage = (client: Duplex, message: string) => {
    if (!client.destroyed && client.writable) {
      client.write(encodeWebSocketFrame(message));
    }
  };

  const broadcastRealtime = (resource: string, action: string, sourceClientId = '') => {
    const message = JSON.stringify({
      type: 'DATA_CHANGED',
      resource,
      action,
      sourceClientId: sourceClientId || undefined,
      timestamp: new Date().toISOString()
    });

    for (const client of realtimeClients) {
      if ((client as any).tenant === context().tenant) {
        void (client as any).authorize().then((valid:boolean)=>{if(valid)sendRealtimeMessage(client,message);else client.destroy();});
      }
    }
  };

  const getRequestClientId = (req: express.Request) => (
    String(req.headers['x-glpi-client-id'] ?? '').trim()
  );

  async function tryProxyRequest(
    req: express.Request,
    targetPath: string,
    options: { hasBody?: boolean; query?: any; method?: string; optional?: boolean; timeoutMs?: number } = {}
  ): Promise<{ status: number; data: any } | null> {
    const method = options.method || req.method;
    const targetBaseUrl = resolveSpringBootUrl(req);
    
    // Construir a URL final do endpoint da API do Spring Boot
    const url = `${targetBaseUrl}${targetPath}`;
    

    
    // Ignora rapidamente o cache se o servidor estiver marcado como offline nos Ãºltimos 20 segundos para evitar respostas lentas.
    const offlineSince = offlineUrls.get(targetBaseUrl);
    if (!options.optional && offlineSince && (Date.now() - offlineSince < 20000)) {
      return null;
    }

    // Encaminhe os cabeÃ§alhos de autorizaÃ§Ã£o como autenticaÃ§Ã£o bÃ¡sica
    const authHeader = req.headers['authorization'];
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Request-Id': String(req.res?.getHeader('X-Request-Id') || '')
    };
    if (authHeader) {
      headers['Authorization'] = authHeader;
    }
    const tenantHeader = String(req.headers['x-whacri-tenant'] ?? '').trim().toLowerCase();
    if (tenantHeader) {
      headers['X-WHACRI-Tenant'] = tenantHeader;
    }


    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

    try {
      const fetchOptions: RequestInit = {
        method,
        headers,
        signal: controller.signal
      };

      if (options.hasBody && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
        const bodyData = JSON.stringify(req.body);
        fetchOptions.body = bodyData;
      }

      const response = await fetch(url, fetchOptions);
      clearTimeout(timeoutId);

      // Limpe offline se tiver sucesso
      offlineUrls.delete(targetBaseUrl);

      const text = await response.text();
      let data;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = text;
      }

      if (!response.ok) {
        console.error(`[PROXY ERROR RESPONSE] ${method} status=${response.status}`);
        console.error(`  Status: ${response.status} ${response.statusText}`);
        console.error(`  Headers: Content-Type=${response.headers.get('content-type')}`);
        // Never log upstream response bodies (may contain personal data or secrets).
      } else {

      }
      return {
        status: response.status,
        data
      };
    } catch (e: any) {
      clearTimeout(timeoutId);
      if (!options.optional) {
        offlineUrls.set(targetBaseUrl, Date.now());
        console.error('proxy_request_failed', {method,supportId:req.res?.getHeader('X-Support-Id')}, e);
      } else {
        console.warn(`[PROXY OPTIONAL] ${method} ${url} indisponível; usando dados locais.`);
      }
      return null;
    }
  }

  // Endpoint de teste de conexão de API em tempo real
  app.post('/api/test-connection', async (req, res) => {
    if (!req.session.credential) return res.status(401).json({error: 'Entre para testar a conexão.'});
    const url = SPRING_BOOT_URL;
    if (!url) {
      return res.status(400).json({ error: 'URL do servidor é requerida' });
    }

    console.log(`[TEST CONNECTION] Testando a conexão com a base  da API personalizada em: ${url}/usuarios`);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`${url}/usuarios`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        },
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      offlineUrls.delete(url);
      return res.json({ 
        success: true, 
        message: 'Conectado com sucesso!', 
        status: response.status 
      });
    } catch (e: any) {
      clearTimeout(timeoutId);
      offlineUrls.set(url, Date.now());
      console.error('connection_check_failed', {supportId:req.res?.getHeader('X-Support-Id')}, e);
      return res.status(503).json({success:false,code:'SERVICE_UNAVAILABLE'});
    }
  });

  const forwardBootstrapRequest = async (req: express.Request, res: express.Response, endpoint: string) => {
    if (WORKFLOW_INTERNAL_KEY.length < 32) {
      return res.status(503).json({ error: 'A chave interna do aplicativo nao foi inicializada.' });
    }

    try {
      const response = await fetch(`${SPRING_BOOT_URL}${endpoint}`, {
        method: req.method,
        headers: {
          'Content-Type': 'application/json',
          'X-Workflow-Internal-Key': WORKFLOW_INTERNAL_KEY,
          'X-Request-Id': String(res.getHeader('X-Request-Id') || '')
        },
        body: req.method === 'GET' ? undefined : JSON.stringify(req.body),
        signal: AbortSignal.timeout(5000)
      });
      const text = await response.text();
      const data = text ? (() => {
        try { return JSON.parse(text); } catch { return { error: text }; }
      })() : {};
      return res.status(response.status).json(data);
    } catch (error: any) {
      console.error('bootstrap_request_failed', {supportId:res.getHeader('X-Support-Id')}, error);
      return res.status(503).json({
        error: 'O backend local ainda nao esta disponivel.',
        code: 'BACKEND_UNAVAILABLE'
      });
    }
  };

  app.get('/api/bootstrap/status', (_req, res) => res.json({required: false}));
  app.post('/api/bootstrap', (_req, res) => res.status(410).json({error: 'Cadastre a empresa no painel do desenvolvedor.'}));

  // Endpoint de autenticação
// Suporta POST /auth/login e POST /api/auth/login
  const handleLogin = async (req: express.Request, res: express.Response) => {
    const { email, senha } = req.body;
    
    const proxyRes = await tryProxyRequest(req, '/auth/login', { hasBody: true, method: 'POST' });
    if (proxyRes) {
      const backendData = proxyRes.data || {};
      if (proxyRes.status >= 400) {
        const backendErrorText = JSON.stringify(backendData).toLowerCase();
        const disabledUser = backendErrorText.includes('disabled')
          || backendErrorText.includes('inativo')
          || backendErrorText.includes('desativado');

        if (disabledUser || proxyRes.status === 403) {
          return res.status(403).json({
            error: 'E-mail ou senha inválidos.'
          });
        }

        if (proxyRes.status === 401) {
          return res.status(401).json({ error: 'E-mail ou senha invalidos.' });
        }

        if (proxyRes.status === 400 || proxyRes.status === 404) {
          return res.status(proxyRes.status).json(backendData);
        }

        return res.status(502).json({
          error: 'O backend nao conseguiu concluir o login. Verifique se a conta esta ativa e tente novamente.'
        });
      }
      const resolvedUser = backendData.user || backendData.usuario || {
        id: backendData.id || 1,
        nome: backendData.nome || backendData.name || (email ? email.split('@')[0] : 'Usuário'),
        email: backendData.email || email,
        cargo: backendData.cargo || backendData.role || 'Usuário',
        ativo: normalizeUsuarioAtivo(backendData)
      };
      const tenantSlug = String(req.headers['x-whacri-tenant'] ?? '').trim().toLowerCase();
      if (!tenantSlug) {
        return res.status(400).json({ error: 'Acesse pelo endereço whacri.com/nome-da-empresa.' });
      }
      const loginToken = backendData.token || `Basic ${Buffer.from(`${tenantSlug}|${email}:${senha}`).toString('base64')}`;
      let loginUser = resolvedUser;

      if (!backendData.user && !backendData.usuario) {
        try {
          const targetBaseUrl = resolveSpringBootUrl(req);
          const usuariosRes = await fetch(`${targetBaseUrl}/usuarios`, {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': loginToken,
              'X-WHACRI-Tenant': tenantSlug
            }
          });

          if (usuariosRes.ok) {
            const usuariosData = await usuariosRes.json();
            if (Array.isArray(usuariosData)) {
              const usuarioEncontrado = usuariosData.find((usuario: any) => (
                String(usuario?.email ?? '').trim().toLowerCase() === String(resolvedUser.email || email || '').trim().toLowerCase()
              ));

              if (usuarioEncontrado) {
                loginUser = usuarioEncontrado;
              }
            }
          }
        } catch (e: any) {
          console.warn('auth_user_resolution_failed', {supportId:res.getHeader('X-Support-Id')}, e);
        }
      }

      if (!backendData.user && !backendData.usuario && context().users.length > 0) {
        const cachedUser = context().users.find((usuario: any) => (
          String(usuario?.email ?? '').trim().toLowerCase() === String(resolvedUser.email || email || '').trim().toLowerCase()
        ));

        if (cachedUser) {
          loginUser = cachedUser;
        }
      }
        // Senha de automatica para garantir que o token de autenticação funcione mesmo que o backend personalizado não retorne um token específico.
      loginUser = withUsuarioStatus(loginUser);

      if (!normalizeUsuarioAtivo(loginUser)) {
        return res.status(403).json({ error: 'Usuario inativo. Solicite reativacao ao administrador.' });
      }

      const resolvedRole = normalizeUserRole(loginUser.role || backendData.role || loginUser.cargo);
      const isAdmin = resolvedRole === 'ADMIN';
      const userWithRole = {
        ...loginUser,
        role: isAdmin ? 'ADMIN' : resolvedRole,
        cargo: isAdmin ? 'Administrador' : (loginUser.cargo || resolvedRole)
      };
      authenticatedUsersByToken.set(loginToken, userWithRole);

      try { await security.login(req, loginToken, tenantSlug); }
      catch { return res.status(503).json({error: 'Não foi possível criar a sessão. Tente novamente.'}); }
      return res.status(proxyRes.status).json({
        token: 'session',
        user: userWithRole
      });
    }

    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.post('/auth/login', handleLogin);
  app.post('/api/auth/login', handleLogin);

  app.post('/api/dev/empresas', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const key = String(req.headers['x-whacri-provisioning-key'] || '');
    if (key.length < 32) return res.status(403).json({ error: 'Informe a chave de provisionamento da instalação.' });
    const { empresaNome, slug, administradorNome, administradorEmail, senha } = req.body || {};
    try {
      const response = await fetch(`${SPRING_BOOT_URL}/public/saas/empresas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WHACRI-Provisioning-Key': key, 'X-Request-Id': String(res.getHeader('X-Request-Id') || '') },
        body: JSON.stringify({ empresaNome, slug, administradorNome, administradorEmail, senha }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      return res.status(response.status).json(data);
    } catch (error) {
      console.error('company_create_failed', {supportId:res.getHeader('X-Support-Id')}, error);
      return res.status(503).json({ error: 'Não foi possível confirmar o cadastro. Verifique o backend e tente abrir o endereço da empresa antes de repetir.' });
    }
  });

  app.get('/api/saas/empresas/:slug', async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,99}$/.test(slug)) {
      return res.status(400).json({ error: 'Endereço da empresa inválido.' });
    }
    const proxyRes = await tryProxyRequest(req, `/public/saas/empresas/${encodeURIComponent(slug)}`, { method: 'GET' });
    if (!proxyRes) return res.status(503).json({ error: 'A plataforma WHACRI está indisponível.' });
    return res.status(proxyRes.status).json(proxyRes.data);
  });

  const hydrateAuthenticatedRequest = async (req: express.Request) => {
    const authHeader = String(req.headers.authorization ?? '').trim();
    if (!authHeader) return null;

    const cachedUser = authenticatedUsersByToken.get(authHeader);
    if (cachedUser) return cachedUser;

    try {
      const response = await fetch(`${resolveSpringBootUrl(req)}/auth/me`, {
        method: 'GET',
        headers: {
          Authorization: authHeader,
          'X-Request-Id': String(req.res?.getHeader('X-Request-Id') || ''),
          'X-WHACRI-Tenant': String(req.headers['x-whacri-tenant'] ?? '').trim().toLowerCase()
        },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return null;

      const authenticatedUser = withUsuarioStatus(await response.json());
      if (!authenticatedUser?.email) return null;
      authenticatedUsersByToken.set(authHeader, authenticatedUser);
      return authenticatedUser;
    } catch (error) {
      console.error('session_lookup_failed', {supportId:req.res?.getHeader('X-Support-Id')}, error);
      return null;
    }
  };

  app.get('/api/auth/session', async (req, res) => {
    const user = await hydrateAuthenticatedRequest(req);
    return user ? res.json({user, token: 'session'}) : res.status(401).json({error: 'Entre novamente.'});
  });

  const getRequestEmail = (req: express.Request) => {
    const authHeader = String(req.headers.authorization ?? '');
    const tokenUser = authenticatedUsersByToken.get(authHeader);
    return String(tokenUser?.email ?? '').trim().toLowerCase();
  };

  const isAdminRequest = (req: express.Request) => {
    const authHeader = String(req.headers.authorization ?? '');
    const tokenUser = authenticatedUsersByToken.get(authHeader);
    if (normalizeUserRole(tokenUser) === 'ADMIN') {
      return true;
    }

    return false;
  };

  const isStaffRequest = (req: express.Request) => {
    const authHeader = String(req.headers.authorization ?? '');
    const tokenUser = authenticatedUsersByToken.get(authHeader);
    const tokenUserRole = normalizeUserRole(tokenUser);
    if (tokenUserRole === 'ADMIN' || tokenUserRole === 'TECNICO') {
      return true;
    }

    return false;
  };

  const getRequestUser = (req: express.Request) => {
    const authHeader = String(req.headers.authorization ?? '');
    const tokenUser = authenticatedUsersByToken.get(authHeader);
    if (tokenUser) {
      return {
        ...tokenUser,
        setor: tokenUser.setor ?? tokenUser.cargo
      };
    }

    return null;
  };

  const normalizeSectorName = (value: any) => String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  const isActiveWorkflowUserInSector = (usuario: any, sector: unknown) => {
    const expectedSector = normalizeSectorName(sector);
    const userSector = normalizeSectorName(usuario?.setor || usuario?.cargo);
    return normalizeUsuarioAtivo(usuario)
      && Boolean(String(usuario?.email ?? '').trim())
      && Boolean(expectedSector)
      && userSector === expectedSector;
  };

  const getRequestSector = (req: express.Request) => {
    const requestUser = getRequestUser(req);
    return String(requestUser?.setor ?? requestUser?.cargo ?? '').trim();
  };

  const isInactiveRequestUser = (req: express.Request) => {
    const requestUser = getRequestUser(req);
    const requestEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const requestId = Number(requestUser?.id ?? 0);

    if (!normalizeUsuarioAtivo(withUsuarioStatus(requestUser))) {
      return true;
    }

    const cachedUser = context().users.find((usuario: any) => {
      const cachedEmail = String(usuario?.email ?? '').trim().toLowerCase();
      const cachedId = Number(usuario?.id ?? 0);

      return (requestEmail && cachedEmail === requestEmail)
        || (requestId > 0 && cachedId === requestId);
    });

    return cachedUser ? !normalizeUsuarioAtivo(withUsuarioStatus(cachedUser)) : false;
  };

  const isRequestOwnerOfChamado = (req: express.Request, chamado: any) => {
    const requestUser = getRequestUser(req);
    const requestUserId = Number(requestUser?.id ?? 0);
    const requestUserEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const requestUserName = String(requestUser?.nome ?? requestUser?.name ?? '').trim().toLowerCase();
    const chamadoUserId = Number(
      chamado?.usuarioId
      ?? chamado?.solicitanteId
      ?? chamado?.usuario?.id
      ?? chamado?.solicitante?.id
      ?? chamado?.usuarioSolicitante?.id
      ?? 0
    );
    const chamadoEmail = String(
      chamado?.usuarioEmail
      ?? chamado?.solicitanteEmail
      ?? chamado?.usuario?.email
      ?? chamado?.solicitante?.email
      ?? chamado?.usuarioSolicitante?.email
      ?? ''
    ).trim().toLowerCase();
    const chamadoNome = String(
      chamado?.usuarioNome
      ?? chamado?.solicitanteNome
      ?? chamado?.usuario?.nome
      ?? chamado?.solicitante?.nome
      ?? chamado?.usuarioSolicitante?.nome
      ?? ''
    ).trim().toLowerCase();

    if (requestUserEmail && chamadoEmail) {
      return chamadoEmail === requestUserEmail;
    }

    if (requestUserName && chamadoNome) {
      return chamadoNome === requestUserName;
    }

    return requestUserId > 0 && chamadoUserId === requestUserId;
  };

  const isRequestOwnerOfChamadoByIdentity = (req: express.Request, chamado: any) => {
    const requestUser = getRequestUser(req);
    const requestUserId = Number(requestUser?.id ?? 0);
    const chamadoUserId = Number(
      chamado?.usuarioId
      ?? chamado?.solicitanteId
      ?? chamado?.usuario?.id
      ?? chamado?.solicitante?.id
      ?? chamado?.usuarioSolicitante?.id
      ?? 0
    );
    if (requestUserId > 0 && chamadoUserId > 0) {
      return requestUserId === chamadoUserId;
    }

    const requestUserEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const chamadoEmail = String(
      chamado?.usuarioEmail
      ?? chamado?.solicitanteEmail
      ?? chamado?.usuario?.email
      ?? chamado?.solicitante?.email
      ?? chamado?.usuarioSolicitante?.email
      ?? ''
    ).trim().toLowerCase();
    return Boolean(requestUserEmail && chamadoEmail && requestUserEmail === chamadoEmail);
  };

  const isProtectedApiPath = (pathname: string) => (
    pathname.startsWith('/api/')
    || pathname === '/usuarios'
    || pathname.startsWith('/usuarios/')
    || pathname === '/equipamentos'
    || pathname.startsWith('/equipamentos/')
    || pathname === '/centros-custo'
    || pathname.startsWith('/centros-custo/')
    || pathname === '/chamados'
    || pathname.startsWith('/chamados/')
    || pathname.startsWith('/workflows/')
    || pathname.startsWith('/api/workflows/')
    || pathname.startsWith('/ocs/')
    || pathname.startsWith('/relatorios/')
  );

  app.use(async (req, res, next) => {
    const pathname = req.path;
    const isLoginPath = pathname === '/auth/login' || pathname === '/api/auth/login';
    const isChamadoCreate = req.method === 'POST' && (pathname === '/api/chamados' || pathname === '/chamados');
    const isChamadoList = req.method === 'GET' && (pathname === '/api/chamados' || pathname === '/chamados');
    const isChamadoComment = req.method === 'POST' && /^\/(?:api\/)?chamados\/\d+\/comentarios$/.test(pathname);
    const isChamadoEdit = req.method === 'PATCH' && /^\/(?:api\/)?chamados\/\d+$/.test(pathname);
    const isAssignmentRead = req.method === 'GET' && /^\/api\/chamados\/(?:technicians|assignment-summary|queue-summary|\d+\/(?:assignments|service-history))$/.test(pathname);
    const isAssignmentWrite = (req.method === 'POST' && /^\/api\/chamados\/\d+\/claim$/.test(pathname)) ||
      (req.method === 'POST' && /^\/api\/chamados\/\d+\/(?:escalate|return-level)$/.test(pathname)) ||
      (req.method === 'PATCH' && /^\/api\/chamados\/\d+\/(assignment|status)$/.test(pathname));
    const isWorkflowPath = pathname.startsWith('/api/workflows/') || pathname.startsWith('/workflows/');

    if (!isProtectedApiPath(pathname) || isLoginPath) {
      return next();
    }

    const authenticatedUser = await hydrateAuthenticatedRequest(req);
    if (!authenticatedUser) {
      return res.status(401).json({ error: 'Sessao invalida ou expirada. Entre novamente.' });
    }

    if (isInactiveRequestUser(req)) {
      return res.status(403).json({ error: 'Usuario inativo. Solicite reativacao ao administrador.' });
    }

    if (isChamadoCreate || isChamadoList || isChamadoComment || isChamadoEdit || isAssignmentRead || isAssignmentWrite) {
      return next();
    }

    if (isWorkflowPath) {
      if (getRequestEmail(req)) {
        return next();
      }

      return res.status(403).json({ error: 'Usuario autenticado nao identificado.' });
    }

    if (!isAdminRequest(req)) {
      return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
    }

    return next();
  });

  // 3. UsuÃ¡rios CRUD
  app.get('/api/usuarios', async (req, res) => {
    const proxyRes = await tryProxyRequest(req, '/usuarios');
    if (proxyRes) {
      if (Array.isArray(proxyRes.data)) {
        context().users = withUsuariosStatus(proxyRes.data);
        return res.status(proxyRes.status).json(context().users);
      }
      return res.status(proxyRes.status).json(proxyRes.data);
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  });
  app.get('/usuarios', async (req, res) => {
    const proxyRes = await tryProxyRequest(req, '/usuarios');
    if (proxyRes) {
      if (Array.isArray(proxyRes.data)) {
        context().users = withUsuariosStatus(proxyRes.data);
        return res.status(proxyRes.status).json(context().users);
      }
      return res.status(proxyRes.status).json(proxyRes.data);
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  });
  
  const handleCreateUsuario = async (req: express.Request, res: express.Response) => {
    // Normalize the request payload so the backend receives the expected user shape.
    const normalizedRole = normalizeUserRole(req.body);
    const ativo = normalizeUsuarioAtivo(req.body);
    req.body = {
      nome: String(req.body?.nome ?? '').trim(),
      email: String(req.body?.email ?? '').trim(),
      role: normalizedRole,
      cargo: String(req.body?.cargo ?? 'UsuÃ¡rio').trim(),
      ativo,
      active: ativo,
      enabled: ativo,
      habilitado: ativo,
      status: ativo ? 'ATIVO' : 'INATIVO',
      situacao: ativo ? 'ATIVO' : 'INATIVO',
      senha: String(req.body?.senha ?? '').trim()
    };

    const proxyRes = await tryProxyRequest(req, '/usuarios', { hasBody: true, method: 'POST' });
    if (proxyRes) {
      if (proxyRes.status < 400 && proxyRes.data && typeof proxyRes.data === 'object') {
        const createdUsuario = withUsuarioStatus({
          ...req.body,
          ...(proxyRes.data as any),
          ativo
        });
        setUsuarioStatusOverride(createdUsuario, ativo);
        const createdEmail = String((createdUsuario as any).email ?? req.body.email ?? '').trim().toLowerCase();
        if (createdEmail) {
          context().users = [
            ...context().users.filter((usuario: any) => (
              String(usuario?.email ?? '').trim().toLowerCase() !== createdEmail
            )),
            createdUsuario
          ];
        }
        broadcastRealtime('usuarios', 'created', getRequestClientId(req));
        return res.status(proxyRes.status).json(createdUsuario);
      }
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    const { nome, email, senha } = req.body;
    if (!nome || !email) {
      return res.status(400).json({ error: 'Nome e email sÃ£o obrigatÃ³rios' });
    }
    if (!senha || senha.length < 6) {
      return res.status(400).json({ error: 'Senha Ã© obrigatÃ³ria e deve ter pelo menos 6 caracteres' });
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.post('/api/usuarios', handleCreateUsuario);
  app.post('/usuarios', handleCreateUsuario);

  const handleUpdateUsuario = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'ID do usuario e obrigatorio' });
    }

    const existingUsuario = context().users.find((usuario: any) => Number(usuario?.id ?? 0) === id);
    const source = {
      ...(existingUsuario || {}),
      ...(req.body || {}),
      id
    };
    const nome = String(source.nome ?? source.name ?? '').trim();
    const email = String(source.email ?? '').trim();
    const role = normalizeUserRole(source);
    const ativo = normalizeUsuarioAtivo(source);

    if (!nome || !email) {
      return res.status(400).json({ error: 'Nome e email sao obrigatorios para atualizar usuario' });
    }

    const requestUser = getRequestUser(req);
    const requestUserId = Number(requestUser?.id ?? 0);
    const requestUserEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const targetEmail = email.toLowerCase();
    if (!ativo && ((requestUserId > 0 && requestUserId === id) || (requestUserEmail && requestUserEmail === targetEmail))) {
      return res.status(400).json({ error: 'Voce nao pode desativar o proprio acesso de administrador.' });
    }

    req.body = {
      id,
      nome,
      email,
      role,
      cargo: String(source.cargo ?? role).trim(),
      ativo,
      active: ativo,
      enabled: ativo,
      habilitado: ativo,
      status: ativo ? 'ATIVO' : 'INATIVO',
      situacao: ativo ? 'ATIVO' : 'INATIVO'
    };

    const preferredMethods = req.method === 'PATCH' ? ['PATCH', 'PUT'] : ['PUT', 'PATCH'];
    let fallbackProxyRes: { status: number; data: any } | null = null;

    for (const method of preferredMethods) {
      const proxyRes = await tryProxyRequest(req, `/usuarios/${id}`, { hasBody: true, method });
      if (!proxyRes) {
        continue;
      }

      const isMethodMissing = proxyRes.status === 404 || proxyRes.status === 405;
      const isLastAttempt = method === preferredMethods[preferredMethods.length - 1];
      if (isMethodMissing && !isLastAttempt) {
        fallbackProxyRes = proxyRes;
        continue;
      }

      if (proxyRes.status < 400) {
        const responseUser = proxyRes.data && typeof proxyRes.data === 'object' && !Array.isArray(proxyRes.data)
          ? proxyRes.data
          : {};
        const updatedUsuario = {
          ...(existingUsuario || {}),
          ...req.body,
          ...responseUser,
          id,
          ativo
        };
        setUsuarioStatusOverride(updatedUsuario, ativo);
        const hasCachedUsuario = context().users.some((usuario: any) => Number(usuario?.id ?? 0) === id);

        context().users = hasCachedUsuario
          ? context().users.map((usuario: any) => Number(usuario?.id ?? 0) === id ? withUsuarioStatus(updatedUsuario) : usuario)
          : [...context().users, withUsuarioStatus(updatedUsuario)];

        // Permissions and active status are reloaded from Spring on subsequent requests.

        broadcastRealtime('usuarios', 'updated', getRequestClientId(req));
        return res.status(proxyRes.status).json(withUsuarioStatus(updatedUsuario));
      }

      return res.status(proxyRes.status).json(proxyRes.data);
    }

    if (fallbackProxyRes) {
      return res.status(fallbackProxyRes.status).json(fallbackProxyRes.data);
    }

    return res.status(503).json({ error: 'API externa indisponivel. Verifique a conexao com o backend.' });
  };
  app.put('/api/usuarios/:id', handleUpdateUsuario);
  app.put('/usuarios/:id', handleUpdateUsuario);
  app.patch('/api/usuarios/:id', handleUpdateUsuario);
  app.patch('/usuarios/:id', handleUpdateUsuario);

  const handleDeleteUsuario = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'ID do usuário é obrigatório' });
    }

    const requestUser = getRequestUser(req);
    const requestUserId = Number(requestUser?.id ?? 0);
    const targetUser = context().users.find((usuario: any) => Number(usuario?.id ?? 0) === id);
    const requestUserEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const targetEmail = String(targetUser?.email ?? '').trim().toLowerCase();
    if ((requestUserId > 0 && requestUserId === id) || (requestUserEmail && targetEmail && requestUserEmail === targetEmail)) {
      return res.status(400).json({ error: 'Você não pode excluir o próprio usuário administrador.' });
    }

    const proxyRes = await tryProxyRequest(req, `/usuarios/${id}`, { method: 'DELETE' });
    if (!proxyRes) {
      return res.status(503).json({ error: 'API externa indisponível. Verifique a conexão com o backend.' });
    }
    if (proxyRes.status >= 400) {
      const proxyData = proxyRes.data && typeof proxyRes.data === 'object'
        ? proxyRes.data
        : { message: String(proxyRes.data || 'Não foi possível excluir o usuário.') };
      return res.status(proxyRes.status).json(proxyData);
    }

    context().users = context().users.filter((usuario: any) => Number(usuario?.id ?? 0) !== id);
    broadcastRealtime('usuarios', 'deleted', getRequestClientId(req));
    return res.status(204).end();
  };
  app.delete('/api/usuarios/:id', handleDeleteUsuario);
  app.delete('/usuarios/:id', handleDeleteUsuario);

  const handleResetUsuarioSenha = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    const senha = String(req.body?.senha ?? '').trim();

    if (!id) {
      return res.status(400).json({ error: 'ID do usuario e obrigatorio' });
    }

    if (!senha || senha.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres' });
    }

    const existingUsuario = context().users.find((usuario: any) => Number(usuario?.id ?? 0) === id);
    if (!existingUsuario) {
      return res.status(404).json({ error: 'Usuario nao encontrado na lista carregada.' });
    }

    const ativo = normalizeUsuarioAtivo(existingUsuario);
    const role = normalizeUserRole(existingUsuario);
    const fullPayload = {
      id,
      nome: String(existingUsuario.nome ?? existingUsuario.name ?? '').trim(),
      email: String(existingUsuario.email ?? '').trim(),
      role,
      cargo: String(existingUsuario.cargo ?? role).trim(),
      ativo,
      active: ativo,
      enabled: ativo,
      habilitado: ativo,
      status: ativo ? 'ATIVO' : 'INATIVO',
      situacao: ativo ? 'ATIVO' : 'INATIVO',
      senha
    };
    const resetPayload = { senha };
    const attempts = [
      { targetPath: `/usuarios/${id}/senha`, method: 'PATCH', body: resetPayload },
      { targetPath: `/usuarios/${id}/password`, method: 'PATCH', body: resetPayload },
      { targetPath: `/usuarios/${id}`, method: 'PATCH', body: fullPayload },
      { targetPath: `/usuarios/${id}`, method: 'PUT', body: fullPayload }
    ];
    let fallbackProxyRes: { status: number; data: any } | null = null;

    for (const attempt of attempts) {
      req.body = attempt.body;
      const proxyRes = await tryProxyRequest(req, attempt.targetPath, { hasBody: true, method: attempt.method });
      if (!proxyRes) {
        continue;
      }

      const isMethodMissing = proxyRes.status === 404 || proxyRes.status === 405;
      if (isMethodMissing) {
        fallbackProxyRes = proxyRes;
        continue;
      }

      if (proxyRes.status < 400) {
        const responseUser = proxyRes.data && typeof proxyRes.data === 'object' && !Array.isArray(proxyRes.data)
          ? proxyRes.data
          : {};
        const updatedUsuario = withUsuarioStatus({
          ...existingUsuario,
          ...responseUser,
          id,
          ativo
        });

        context().users = context().users.map((usuario: any) => (
          Number(usuario?.id ?? 0) === id ? updatedUsuario : usuario
        ));
        broadcastRealtime('usuarios', 'updated', getRequestClientId(req));
        return res.status(proxyRes.status).json(updatedUsuario);
      }

      return res.status(proxyRes.status).json(proxyRes.data);
    }

    if (fallbackProxyRes) {
      return res.status(fallbackProxyRes.status).json(fallbackProxyRes.data);
    }

    return res.status(503).json({ error: 'API externa indisponivel. Verifique a conexao com o backend.' });
  };
  app.patch('/api/usuarios/:id/senha', handleResetUsuarioSenha);
  app.patch('/usuarios/:id/senha', handleResetUsuarioSenha);
  app.patch('/api/usuarios/:id/password', handleResetUsuarioSenha);
  app.patch('/usuarios/:id/password', handleResetUsuarioSenha);

  // 4. Centros de Custo CRUD
  app.get('/api/centros-custo', async (req, res) => {
    const proxyRes = await tryProxyRequest(req, '/centros-custo');
    if (proxyRes) return res.status(proxyRes.status).json(proxyRes.data);
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  });
  app.get('/centros-custo', async (req, res) => {
    const proxyRes = await tryProxyRequest(req, '/centros-custo');
    if (proxyRes) return res.status(proxyRes.status).json(proxyRes.data);
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  });
  
  const handleCreateCC = async (req: express.Request, res: express.Response) => {
    const parseBudgetLimit = (value: unknown) => {
      if (typeof value === 'number') {
        return Number.isFinite(value) ? value : 0;
      }

      const cleanValue = String(value ?? '').trim().replace(/[^\d,.-]/g, '');
      const normalizedValue = cleanValue.includes(',')
        ? cleanValue.replace(/\./g, '').replace(',', '.')
        : /^\d{1,3}(\.\d{3})+$/.test(cleanValue)
          ? cleanValue.replace(/\./g, '')
          : cleanValue;
      const parsedValue = Number(normalizedValue);
      return Number.isFinite(parsedValue) ? parsedValue : 0;
    };
    const normalizedLimiteOrcamento = parseBudgetLimit(
      req.body?.limiteOrcamento
      ?? req.body?.limite
      ?? req.body?.orcamento
      ?? req.body?.limiteOrcamentario
      ?? req.body?.limiteOrcamentoDefinido
      ?? req.body?.limiteOrcamentarioAnual
      ?? req.body?.limiteAnual
      ?? req.body?.valorLimite
      ?? req.body?.valorOrcamento
      ?? req.body?.limiteTotal
      ?? req.body?.limiteorcamento
      ?? req.body?.limite_orcamento
      ?? req.body?.budgetLimit
    );
    req.body = {
      ...req.body,
      limiteOrcamento: normalizedLimiteOrcamento,
      limite: normalizedLimiteOrcamento,
      orcamento: normalizedLimiteOrcamento,
      limiteOrcamentario: normalizedLimiteOrcamento,
      limiteOrcamentoDefinido: normalizedLimiteOrcamento,
      limiteOrcamentarioAnual: normalizedLimiteOrcamento,
      limiteAnual: normalizedLimiteOrcamento,
      valorLimite: normalizedLimiteOrcamento,
      valorOrcamento: normalizedLimiteOrcamento,
      limiteTotal: normalizedLimiteOrcamento,
      limiteorcamento: normalizedLimiteOrcamento,
      limite_orcamento: normalizedLimiteOrcamento,
      budgetLimit: normalizedLimiteOrcamento
    };

    const proxyRes = await tryProxyRequest(req, '/centros-custo', { hasBody: true, method: 'POST' });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('centros-custo', 'created', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    const { nome, codigo, limiteOrcamento } = req.body;
    if (!nome || !codigo) {
      return res.status(400).json({ error: 'Nome e cÃ³digo sÃ£o obrigatÃ³rios' });
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.post('/api/centros-custo', handleCreateCC);
  app.post('/centros-custo', handleCreateCC);

  const handleUpdateCC = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'ID do centro de custo ÃƒÂ© obrigatÃƒÂ³rio' });
    }

    const parseBudgetLimit = (value: unknown) => {
      if (typeof value === 'number') {
        return Number.isFinite(value) ? value : 0;
      }

      const cleanValue = String(value ?? '').trim().replace(/[^\d,.-]/g, '');
      const normalizedValue = cleanValue.includes(',')
        ? cleanValue.replace(/\./g, '').replace(',', '.')
        : /^\d{1,3}(\.\d{3})+$/.test(cleanValue)
          ? cleanValue.replace(/\./g, '')
          : cleanValue;
      const parsedValue = Number(normalizedValue);
      return Number.isFinite(parsedValue) ? parsedValue : 0;
    };
    const normalizedLimiteOrcamento = parseBudgetLimit(
      req.body?.limiteOrcamento
      ?? req.body?.limite
      ?? req.body?.orcamento
      ?? req.body?.limiteOrcamentario
      ?? req.body?.limiteOrcamentoDefinido
      ?? req.body?.limiteOrcamentarioAnual
      ?? req.body?.limiteAnual
      ?? req.body?.valorLimite
      ?? req.body?.valorOrcamento
      ?? req.body?.limiteTotal
      ?? req.body?.limiteorcamento
      ?? req.body?.limite_orcamento
      ?? req.body?.budgetLimit
    );
    req.body = {
      ...req.body,
      id,
      limiteOrcamento: normalizedLimiteOrcamento,
      limite: normalizedLimiteOrcamento,
      orcamento: normalizedLimiteOrcamento,
      limiteOrcamentario: normalizedLimiteOrcamento,
      limiteOrcamentoDefinido: normalizedLimiteOrcamento,
      limiteOrcamentarioAnual: normalizedLimiteOrcamento,
      limiteAnual: normalizedLimiteOrcamento,
      valorLimite: normalizedLimiteOrcamento,
      valorOrcamento: normalizedLimiteOrcamento,
      limiteTotal: normalizedLimiteOrcamento,
      limiteorcamento: normalizedLimiteOrcamento,
      limite_orcamento: normalizedLimiteOrcamento,
      budgetLimit: normalizedLimiteOrcamento
    };

    const proxyRes = await tryProxyRequest(req, `/centros-custo/${id}`, { hasBody: true, method: req.method });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('centros-custo', 'updated', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

  };
  app.put('/api/centros-custo/:id', handleUpdateCC);
  app.put('/centros-custo/:id', handleUpdateCC);
  app.patch('/api/centros-custo/:id', handleUpdateCC);
  app.patch('/centros-custo/:id', handleUpdateCC);

  // 5. Equipamentos CRUD
  const handleGetEquipamentos = async (req: express.Request, res: express.Response) => {
    const proxyRes = await tryProxyRequest(req, '/equipamentos');
    if (proxyRes) return res.status(proxyRes.status).json(proxyRes.data);
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.get('/api/equipamentos', handleGetEquipamentos);
  app.get('/equipamentos', handleGetEquipamentos);

  const handleCreateEquipamento = async (req: express.Request, res: express.Response) => {
    const proxyRes = await tryProxyRequest(req, '/equipamentos', { hasBody: true, method: 'POST' });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('equipamentos', 'created', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    const { nome, tipo, serialNumber, marca, modelo, valorAquisicao, dataAquisicao, centroCustoId, status } = req.body;
    if (!nome || !serialNumber || !centroCustoId) {
      return res.status(400).json({ error: 'Nome, Serial Number e Centro de Custo sÃ£o obrigatÃ³rios' });
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.post('/api/equipamentos', handleCreateEquipamento);
  app.post('/equipamentos', handleCreateEquipamento);

  const handleUpdateEquipamento = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'ID do equipamento Ã© obrigatÃ³rio' });
    }

    const proxyRes = await tryProxyRequest(req, `/equipamentos/${id}`, { hasBody: true, method: 'PUT' });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('equipamentos', 'updated', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.put('/api/equipamentos/:id', handleUpdateEquipamento);
  app.put('/equipamentos/:id', handleUpdateEquipamento);

  // 7. Chamados CRUD e status controls
  const handleGetChamados = async (req: express.Request, res: express.Response) => {
    const proxyRes = await tryProxyRequest(req, '/chamados');
    if (proxyRes) {
      const sanitizedData = withSanitizedChamados(proxyRes.data);

      if (isStaffRequest(req) || !Array.isArray(sanitizedData)) {
        return res.status(proxyRes.status).json(sanitizedData);
      }

      const requestUser = getRequestUser(req);
      const requestUserId = Number(requestUser?.id ?? 0);
      const requestUserEmail = String(requestUser?.email ?? '').trim().toLowerCase();
      const requestUserName = String(requestUser?.nome ?? requestUser?.name ?? '').trim().toLowerCase();

      const chamadosDoUsuario = sanitizedData.filter((chamado: any) => {
        const chamadoUserId = Number(
          chamado?.usuarioId
          ?? chamado?.solicitanteId
          ?? chamado?.usuario?.id
          ?? chamado?.solicitante?.id
          ?? chamado?.usuarioSolicitante?.id
          ?? 0
        );
        const chamadoEmail = String(
          chamado?.usuarioEmail
          ?? chamado?.solicitanteEmail
          ?? chamado?.usuario?.email
          ?? chamado?.solicitante?.email
          ?? chamado?.usuarioSolicitante?.email
          ?? ''
        ).trim().toLowerCase();
        const chamadoNome = String(
          chamado?.usuarioNome
          ?? chamado?.solicitanteNome
          ?? chamado?.usuario?.nome
          ?? chamado?.solicitante?.nome
          ?? chamado?.usuarioSolicitante?.nome
          ?? ''
        ).trim().toLowerCase();

        if (requestUserEmail && chamadoEmail) {
          return chamadoEmail === requestUserEmail;
        }

        if (requestUserName && chamadoNome) {
          return chamadoNome === requestUserName;
        }

        return requestUserId > 0 && chamadoUserId === requestUserId;
      });

      return res.status(proxyRes.status).json(chamadosDoUsuario);
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.get('/api/chamados', handleGetChamados);
  app.get('/chamados', handleGetChamados);

  app.all(/^\/api\/chamados\/(?:technicians|assignment-summary|queue-summary|\d+\/(?:assignment|claim|assignments|service-history|escalate|return-level))$/, async (req, res) => {
    const path = req.path.replace(/^\/api/, '');
    const valid = (req.method === 'GET' && /\/(technicians|assignment-summary|queue-summary|assignments|service-history)$/.test(path)) ||
      (req.method === 'PATCH' && path.endsWith('/assignment')) ||
      (req.method === 'POST' && /\/(claim|escalate|return-level)$/.test(path));
    if (!valid) return res.sendStatus(405);
    const query = new URLSearchParams();
    for (const key of ['search','page','from','to']) if (typeof req.query[key] === 'string') query.set(key, req.query[key] as string);
    const result = await tryProxyRequest(req, path + (query.size ? '?' + query : ''), {method: req.method, hasBody: req.method === 'PATCH' || (req.method === 'POST' && !path.endsWith('/claim'))});
    if (!result) return res.status(503).json({message: 'Não foi possível concluir a atribuição. Tente novamente.'});
    if (result.status < 400 && req.method !== 'GET') broadcastRealtime('chamados', path.endsWith('/escalate') ? 'escalation' : path.endsWith('/return-level') ? 'return-level' : 'assignment', getRequestClientId(req));
    return res.status(result.status).json(result.data);
  });

  const handleCreateChamado = async (req: express.Request, res: express.Response) => {
    const requestEmail = getRequestEmail(req);
    const requestUser = getRequestUser(req);
    const cachedRequestUser = context().users.find((usuario: any) => (
      String(usuario?.email ?? '').trim().toLowerCase() === requestEmail
    ));
    const requestedUsuarioId = Number(
      req.body?.usuarioId
      ?? req.body?.usuarioSolicitante?.id
      ?? req.body?.usuario?.id
      ?? 0
    );
    const usuarioId = isAdminRequest(req)
      ? requestedUsuarioId
      : Number(requestUser?.id ?? cachedRequestUser?.id ?? 0);
    const usuarioDoChamado = context().users.find((usuario: any) => (
      Number(usuario?.id ?? 0) === usuarioId
    ));
    const equipamentoId = Number(
      req.body?.equipamentoId
      ?? req.body?.equipamento?.id
      ?? 0
    );
    const setorSolicitante = String(
      usuarioDoChamado?.cargo
      ?? usuarioDoChamado?.setor
      ?? requestUser?.cargo
      ?? requestUser?.setor
      ?? cachedRequestUser?.cargo
      ?? cachedRequestUser?.setor
      ?? ''
    ).trim();

    req.body = {
      titulo: String(req.body?.titulo ?? '').trim(),
      descricao: String(req.body?.descricao ?? '').trim(),
      prioridade: String(req.body?.prioridade ?? 'MEDIA').trim(),
      usuarioId,
      usuarioSolicitante: usuarioId ? { id: usuarioId } : undefined,
      setorSolicitante: setorSolicitante || undefined,
      equipamentoId: equipamentoId || undefined,
      equipamento: equipamentoId ? { id: equipamentoId } : undefined,
      anexos: Array.isArray(req.body?.anexos)
        ? req.body.anexos
            .filter((anexo: any) => String(anexo?.dados ?? '').startsWith('data:image/'))
            .map((anexo: any) => ({
              nomeArquivo: String(anexo?.nomeArquivo ?? 'imagem-chamado'),
              tipoConteudo: String(anexo?.tipoConteudo ?? 'image/*'),
              dados: String(anexo?.dados ?? '')
            }))
        : []
    };

      const proxyRes = await tryProxyRequest(req, '/chamados', { hasBody: true, method: 'POST' });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('chamados', 'created', getRequestClientId(req));
      return res.status(proxyRes.status).json(withSanitizedChamados(proxyRes.data));
    }

    const { titulo } = req.body;
    if (!titulo || !usuarioId) {
      return res.status(400).json({ error: 'TÃ­tulo e UsuÃ¡rio solicitante sÃ£o obrigatÃ³rios' });
    }
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.post('/api/chamados', handleCreateChamado);
  app.post('/chamados', handleCreateChamado);

  const handleUpdateChamadoContent = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID do chamado é obrigatório.' });
    }
    if (typeof req.body?.titulo !== 'string' || typeof req.body?.descricao !== 'string') {
      return res.status(400).json({ error: 'Informe o título e a descrição do chamado.' });
    }

    const titulo = req.body.titulo.trim();
    const descricao = req.body.descricao.trim();
    if (!titulo) {
      return res.status(400).json({ error: 'O título do chamado é obrigatório.' });
    }
    if (titulo.length > 255) {
      return res.status(400).json({ error: 'O título pode ter no máximo 255 caracteres.' });
    }
    if (descricao.length > 2000) {
      return res.status(400).json({ error: 'A descrição pode ter no máximo 2000 caracteres.' });
    }

    const chamadoProxy = await tryProxyRequest(req, `/chamados/${id}`, { method: 'GET' });
    if (!chamadoProxy) {
      return res.status(503).json({ error: 'API externa indisponível. Não foi possível validar o chamado.' });
    }
    if (chamadoProxy.status >= 400) {
      return res.status(chamadoProxy.status).json(chamadoProxy.data);
    }
    if (!isAdminRequest(req) && !isRequestOwnerOfChamadoByIdentity(req, chamadoProxy.data)) {
      return res.status(403).json({ error: 'Você só pode editar os chamados que abriu.' });
    }

    req.body = { titulo, descricao };
    const proxyRes = await tryProxyRequest(req, `/chamados/${id}`, { hasBody: true, method: 'PATCH' });
    if (!proxyRes) {
      return res.status(503).json({ error: 'API externa indisponível. Não foi possível atualizar o chamado.' });
    }
    if (proxyRes.status < 400) {
      broadcastRealtime('chamados', 'updated', getRequestClientId(req));
    }
    return res.status(proxyRes.status).json(withSanitizedChamados(proxyRes.data));
  };
  app.patch('/api/chamados/:id', handleUpdateChamadoContent);
  app.patch('/chamados/:id', handleUpdateChamadoContent);

  // Status updates matching PATCH `/chamados/{id}/status?status=EM_ATENDIMENTO`
  const handlePatchChamadoStatus = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    const statusQuery = String(req.query.status ?? '').trim();

    if (!statusQuery) {
      return res.status(400).json({ error: 'Status Ã© obrigatÃ³rio via query param (?status=...)' });
    }

    req.body = { status: statusQuery };
    const proxyRes = await tryProxyRequest(req, `/chamados/${id}/status?status=${encodeURIComponent(statusQuery)}`, { hasBody: true, method: 'PATCH' });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('chamados', 'status', getRequestClientId(req));
      return res.status(proxyRes.status).json(withSanitizedChamados(proxyRes.data));
    }

    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.patch('/api/chamados/:id/status', handlePatchChamadoStatus);
  app.patch('/chamados/:id/status', handlePatchChamadoStatus);

  const handleCreateChamadoComentario = async (req: express.Request, res: express.Response) => {
    const id = Number(req.params.id);
    const mensagem = String(req.body?.mensagem ?? '').trim();

    if (!id) {
      return res.status(400).json({ error: 'ID do chamado e obrigatorio' });
    }

    if (!mensagem) {
      return res.status(400).json({ error: 'Comentario nao pode ser vazio' });
    }

    if (!isStaffRequest(req)) {
      const chamadosProxy = await tryProxyRequest(req, '/chamados', { method: 'GET' });

      if (!chamadosProxy) {
        return res.status(503).json({ error: 'API externa indisponivel. Nao foi possivel validar o chamado.' });
      }

      if (chamadosProxy.status >= 400) {
        return res.status(chamadosProxy.status).json(chamadosProxy.data);
      }

      const chamado = Array.isArray(chamadosProxy.data)
        ? chamadosProxy.data.find((item: any) => Number(item?.id) === id)
        : null;

      if (!chamado) {
        return res.status(404).json({ error: 'Chamado nao encontrado para este usuario.' });
      }

      if (!isRequestOwnerOfChamado(req, chamado)) {
        return res.status(403).json({ error: 'Voce so pode comentar nos seus proprios chamados.' });
      }
    }

    const requestUser = getRequestUser(req);
    const requestRole = isStaffRequest(req) ? normalizeUserRole(requestUser) : 'USUARIO';
    const autorRole = requestRole === 'TECNICO' || requestRole === 'ADMIN'
      ? requestRole
      : 'USUARIO';
    const autorId = Number(requestUser?.id ?? req.body?.autorId ?? 0);
    const autorNome = String(
      requestUser?.nome
      ?? requestUser?.name
      ?? req.body?.autorNome
      ?? requestUser?.email
      ?? 'Usuario'
    ).trim() || 'Usuario';

    req.body = {
      mensagem,
      autorId: Number.isFinite(autorId) && autorId > 0 ? autorId : undefined,
      autorNome,
      autorRole
    };

    const proxyRes = await tryProxyRequest(req, `/chamados/${id}/comentarios`, { hasBody: true, method: 'POST' });
    if (proxyRes) {
      if (proxyRes.status < 400) broadcastRealtime('chamados', 'comment', getRequestClientId(req));
      return res.status(proxyRes.status).json(withSanitizedChamados(proxyRes.data));
    }

    return res.status(503).json({ error: 'API externa indisponivel. Verifique a conexao com o backend.' });
  };
  app.post('/api/chamados/:id/comentarios', handleCreateChamadoComentario);
  app.post('/chamados/:id/comentarios', handleCreateChamadoComentario);

  // 8. Dashboard Data Endpoint
  const handleGetDashboard = async (req: express.Request, res: express.Response) => {
    const proxyRes = await tryProxyRequest(req, '/relatorios/dashboard');
    if (proxyRes) return res.status(proxyRes.status).json(proxyRes.data);
    return res.status(503).json({ error: 'API externa indisponÃ­vel. Verifique a conexÃ£o com o backend.' });
  };
  app.get('/api/relatorios/dashboard', handleGetDashboard);
  app.get('/relatorios/dashboard', handleGetDashboard);

  // 9. Workflows
  const parseWorkflowStepConfig = (step: any, index: number) => {
    if (typeof step === 'object' && step) {
      return {
        nome: String(step.nome ?? step.name ?? `Etapa ${index + 1}`).trim(),
        responsavel: String(step.responsavel ?? step.responsavelValor ?? step.assignedGroup ?? step.nome ?? step.name ?? `Etapa ${index + 1}`).trim(),
        prazoHoras: Number(step.prazoHoras ?? step.deadlineHours ?? 24)
      };
    }

    const [nome, responsavel, prazoHoras] = String(step ?? '').split('|').map((value) => value.trim());
    return {
      nome: nome || `Etapa ${index + 1}`,
      responsavel: responsavel || nome || `Etapa ${index + 1}`,
      prazoHoras: Number(prazoHoras || 24)
    };
  };

  const createWorkflowStep = (stepConfig: any, index: number) => {
    const config = parseWorkflowStepConfig(stepConfig, index);
    const baseKey = String(config.nome || `ETAPA_${index + 1}`)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase() || `ETAPA_${index + 1}`;
    return {
    id: index + 1,
    chave: `${baseKey}_${index + 1}`,
    nome: config.nome,
    tipo: 'TAREFA',
    responsavelTipo: 'GRUPO',
    responsavelValor: config.responsavel,
    prazoHoras: Number.isFinite(config.prazoHoras) && config.prazoHoras > 0 ? config.prazoHoras : 24,
    ordem: index + 1
    };
  };

  const createWorkflowDefinition = (name: string, stepNames: string[], id: number) => {
    const cleanStepNames = stepNames.filter((step: any) => String(typeof step === 'string' ? step : step?.nome ?? step?.name ?? '').trim());
    const steps = (cleanStepNames.length ? cleanStepNames : ['TI | TI | 24', 'Financeiro | Financeiro | 24', 'Compras | Compras | 24', 'RH | RH | 24']).map(createWorkflowStep);
    const transitions = steps.slice(0, -1).map((step, index) => ({
      id: index + 1,
      fromStep: step,
      toStep: steps[index + 1],
      acao: 'CONCLUIR',
      nome: 'Concluir etapa',
      ordem: index + 1
    }));

    return {
      id,
      chave: String(name || `PROCESSO_${id}`)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toUpperCase(),
      nome: String(name || `Processo ${id}`).trim(),
      descricao: 'Fluxo configuravel criado pela tela de Workflows.',
      instrucoes: '',
      versao: 1,
      ativo: true,
      steps,
      transitions,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  };

  const fallbackWorkflowDefinition = {
    id: 1,
    chave: 'COMPRA_DE_EQUIPAMENTO',
    nome: 'Compra de Equipamento',
    descricao: 'Fluxo local configuravel para compra de equipamento.',
    versao: 1,
    ativo: true,
    steps: [
      createWorkflowStep('TI | TI | 24', 0),
      createWorkflowStep('Financeiro | Financeiro | 24', 1),
      createWorkflowStep('Compras | Compras | 24', 2),
      createWorkflowStep('RH | RH | 24', 3)
    ],
    transitions: [] as any[]
  };
  fallbackWorkflowDefinition.transitions = fallbackWorkflowDefinition.steps.slice(0, -1).map((step: any, index: number) => ({
    id: index + 1,
    fromStep: step,
    toStep: fallbackWorkflowDefinition.steps[index + 1],
    acao: 'CONCLUIR',
    nome: 'Concluir etapa',
    ordem: index + 1
  }));
  const fallbackWorkflowDefinitions: any[] = [fallbackWorkflowDefinition];
  const fallbackWorkflowInstances: any[] = [];
  const fallbackWorkflowTasks: any[] = [];

  const getWorkflowStepKey = (step: any, fallbackIndex = 0) => {
    const id = Number(step?.id ?? 0);
    const ordem = Number(step?.ordem ?? 0);
    const position = ordem || fallbackIndex + 1 || id || 1;
    return `step_${id || position}_${position}`;
  };

  const workflowStoreUrl = `${SPRING_BOOT_URL.replace(/\/+$/, '')}/internal/workflows/store`;

  const saveWorkflowStoreToBackend = async (state: any) => {
    if (WORKFLOW_INTERNAL_KEY.length < 32) {
      throw new Error('WORKFLOW_INTERNAL_KEY nao configurada corretamente.');
    }
    const response = await fetch(workflowStoreUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Workflow-Internal-Key': WORKFLOW_INTERNAL_KEY
      },
      body: JSON.stringify(state),
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
      throw new Error(`Backend respondeu HTTP ${response.status}.`);
    }
  };

  const loadWorkflowStoreFromBackend = async () => {
    if (WORKFLOW_INTERNAL_KEY.length < 32) {
      throw new Error('WORKFLOW_INTERNAL_KEY nao configurada corretamente.');
    }
    const response = await fetch(workflowStoreUrl, {
      headers: { 'X-Workflow-Internal-Key': WORKFLOW_INTERNAL_KEY },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) {
      throw new Error(`Backend respondeu HTTP ${response.status}.`);
    }
    return response.json();
  };

  const serializeWorkflowTask = (task: any) => ({
    ...task,
    instanceId: Number(task?.instance?.id ?? task?.instanceId ?? 0),
    stepId: Number(task?.step?.id ?? task?.stepId ?? 0),
    instance: undefined
  });

  const persistWorkflowStore = async () => {
    const state = {
      definitions: fallbackWorkflowDefinitions,
      instances: fallbackWorkflowInstances,
      tasks: fallbackWorkflowTasks.map(serializeWorkflowTask)
    };
    await saveWorkflowStoreToBackend(state);
  };

  const hydrateWorkflowTask = (storedTask: any) => {
    const instanceId = Number(storedTask?.instanceId ?? storedTask?.instance?.id ?? 0);
    const stepId = Number(storedTask?.stepId ?? storedTask?.step?.id ?? 0);
    const instance = fallbackWorkflowInstances.find((item: any) => Number(item?.id ?? 0) === instanceId);
    const step = instance?.definition?.steps?.find((item: any) => Number(item?.id ?? 0) === stepId)
      ?? storedTask?.step;

    return {
      ...storedTask,
      instance,
      step
    };
  };

  const loadWorkflowStore = async () => {
    const loadData = (definitions: any[], instances: any[], tasks: any[]) => {
      if (definitions.length > 0) {
        fallbackWorkflowDefinitions.splice(0, fallbackWorkflowDefinitions.length, ...definitions);
      }
      fallbackWorkflowInstances.splice(0, fallbackWorkflowInstances.length, ...instances);
      fallbackWorkflowTasks.splice(0, fallbackWorkflowTasks.length, ...tasks.map(hydrateWorkflowTask));
    };

    if (WORKFLOW_INTERNAL_KEY.length < 32) {
      console.warn('[Workflows] WORKFLOW_INTERNAL_KEY ausente; iniciando sem carregar o armazenamento persistente.');
      return;
    }

    try {
      const backendData: any = await loadWorkflowStoreFromBackend();
      const definitions = Array.isArray(backendData?.definitions) ? backendData.definitions : [];
      const instances = Array.isArray(backendData?.instances) ? backendData.instances : [];
      const tasks = Array.isArray(backendData?.tasks) ? backendData.tasks : [];
      loadData(definitions, instances, tasks);
      console.log(`[Workflows] ${fallbackWorkflowInstances.length} processo(s) carregado(s) exclusivamente do PostgreSQL.`);
    } catch (error: any) {
      console.warn(`[Workflows] Backend indisponivel na inicializacao: ${error?.message || error}`);
    }
  };

  await loadWorkflowStore();

  const getNextWorkflowId = (items: any[]) => (
    items.reduce((maxId, item) => Math.max(maxId, Number(item?.id ?? 0)), 0) + 1
  );

  const getWorkflowNotificationEmails = (requestedEmails: unknown) => {
    const hasExplicitSelection = requestedEmails !== undefined && requestedEmails !== null;
    const requestedSet = new Set(
      (Array.isArray(requestedEmails) ? requestedEmails : String(requestedEmails ?? '').split(/[;,]/))
        .map((email: unknown) => String(email ?? '').trim().toLowerCase())
        .filter(Boolean)
    );

    return Array.from(new Set(
      context().users
        .filter((usuario: any) => {
          const role = normalizeUserRole(usuario);
          const email = String(usuario?.email ?? '').trim().toLowerCase();
          const isWorkflowRole = role === 'TECNICO' || role === 'ADMIN';

          return normalizeUsuarioAtivo(usuario)
            && isWorkflowRole
            && email
            && (!hasExplicitSelection || requestedSet.has(email));
        })
        .map((usuario: any) => String(usuario.email).trim().toLowerCase())
    ));
  };

  const isHtmlPayload = (data: any) => (
    typeof data === 'string' && /^\s*<!doctype|^\s*<html/i.test(data)
  );

  const getFallbackWorkflowData = (pathName: string) => {
    if (pathName.endsWith('/definitions')) return fallbackWorkflowDefinitions;
    if (pathName.endsWith('/instances')) return fallbackWorkflowInstances;
    if (pathName.endsWith('/tasks')) return fallbackWorkflowTasks;
    return null;
  };

  const isTaskVisibleForRequest = (req: express.Request, task: any) => {
    if (isAdminRequest(req)) {
      return true;
    }
    if (isStaffRequest(req) && isInstanceCreatorForRequest(req, task?.instance)) {
      return true;
    }

    const requestUser = getRequestUser(req);
    const requestUserId = Number(requestUser?.id ?? 0);
    const requestEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const claimedUserId = Number(task?.claimedBy?.id ?? 0);
    const claimedEmail = String(task?.claimedBy?.email ?? '').trim().toLowerCase();
    if (claimedUserId > 0 || claimedEmail) {
      return (requestUserId > 0 && claimedUserId === requestUserId)
        || (!!requestEmail && !!claimedEmail && requestEmail === claimedEmail);
    }
    const assignedUsers = Array.isArray(task?.assignedUsers) && task.assignedUsers.length > 0
      ? task.assignedUsers
      : task?.assignedUser ? [task.assignedUser] : [];
    if (assignedUsers.length > 0) {
      return assignedUsers.some((assignedUser: any) => {
        const assignedUserId = Number(assignedUser?.id ?? 0);
        const assignedEmail = String(assignedUser?.email ?? '').trim().toLowerCase();
        return (requestUserId > 0 && assignedUserId === requestUserId)
          || (!!requestEmail && !!assignedEmail && requestEmail === assignedEmail);
      });
    }

    if (!isStaffRequest(req)) {
      return false;
    }

    const requestSector = normalizeSectorName(getRequestSector(req));
    const targetSector = normalizeSectorName(task?.assignedGroup || task?.assignedRole || task?.step?.responsavelValor || task?.step?.nome);
    return !!requestSector && !!targetSector && (
      requestSector === targetSector
      || requestSector.includes(targetSector)
      || targetSector.includes(requestSector)
    );
  };

  const isInstanceRequesterForRequest = (req: express.Request, instance: any) => {
    const requestUser = getRequestUser(req);
    const requestId = Number(requestUser?.id ?? 0);
    const requestEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const requesterId = Number(instance?.solicitante?.id ?? instance?.requester?.id ?? instance?.requesterId ?? 0);
    let requesterEmail = String(instance?.solicitante?.email ?? instance?.requester?.email ?? instance?.requesterEmail ?? '').trim().toLowerCase();
    if (!requesterEmail && instance?.formDataJson) {
      try {
        const formData = JSON.parse(String(instance.formDataJson));
        requesterEmail = String(formData?.requesterEmail ?? '').trim().toLowerCase();
      } catch { /* ignore malformed legacy form data */ }
    }

    return (requestId > 0 && requesterId > 0 && requestId === requesterId)
      || (!!requestEmail && !!requesterEmail && requestEmail === requesterEmail);
  };

  const filterWorkflowDataForRequest = (req: express.Request, pathName: string, data: any) => {
    if (isAdminRequest(req) || !Array.isArray(data)) {
      return data;
    }

    if (pathName.endsWith('/tasks')) {
      return data.filter((task) => isTaskVisibleForRequest(req, task));
    }

    if (pathName.endsWith('/instances')) {
      const visibleInstanceIds = new Set(
        fallbackWorkflowTasks
          .filter((task) => isTaskVisibleForRequest(req, task))
          .map((task) => Number(task?.instance?.id ?? 0))
      );
      return data.filter((instance) => (
        visibleInstanceIds.has(Number(instance?.id ?? 0))
        || isInstanceRequesterForRequest(req, instance)
      ));
    }

    return data;
  };

  const isInstanceCreatorForRequest = (req: express.Request, instance: any) => {
    const requestUser = getRequestUser(req);
    const requestId = Number(requestUser?.id ?? 0);
    const requestEmail = String(requestUser?.email ?? '').trim().toLowerCase();
    const createdById = Number(instance?.createdBy?.id ?? 0);
    const createdByEmail = String(instance?.createdBy?.email ?? '').trim().toLowerCase();
    let formData: any = {};
    try { formData = instance?.formDataJson ? JSON.parse(instance.formDataJson) : {}; } catch { formData = {}; }
    const legacyCreatorEmail = String(formData?.criadoPorEmail ?? formData?.history?.[0]?.actor ?? '').trim().toLowerCase();

    return (requestId > 0 && createdById > 0 && requestId === createdById)
      || (!!requestEmail && !!createdByEmail && requestEmail === createdByEmail)
      || (!!requestEmail && !!legacyCreatorEmail && requestEmail === legacyCreatorEmail);
  };

  const getWorkflowSectorEmails = (sector: unknown) => {
    const targetSector = normalizeSectorName(sector);
    if (!targetSector) return [];
    return Array.from(new Set(
      context().users
        .filter((usuario: any) => {
          const userSector = normalizeSectorName(usuario?.setor ?? usuario?.cargo);
          return normalizeUsuarioAtivo(usuario) && userSector === targetSector;
        })
        .map((usuario: any) => String(usuario?.email ?? '').trim().toLowerCase())
        .filter(Boolean)
    ));
  };

  const escapeHtml = (value: unknown) => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

  const sendWorkflowAssignmentEmail = async (task: any) => {
    if (!smtpTransport || !task?.instance || !task?.step) return;
    const sector = task.assignedGroup ?? task.step?.responsavelValor ?? task.step?.nome;
    let formData: any = {};
    try {
      formData = task.instance.formDataJson ? JSON.parse(task.instance.formDataJson) : {};
    } catch {
      formData = {};
    }
    const hasExplicitAssignments = Object.prototype.hasOwnProperty.call(task, 'assignedUsers')
      || Boolean(task?.assignedUser);
    const storedAssignedUsers = Array.isArray(task?.assignedUsers) && task.assignedUsers.length > 0
      ? task.assignedUsers
      : task?.assignedUser ? [task.assignedUser] : [];
    const assignedUsers = storedAssignedUsers
      .map((assignedUser: any) => {
        const assignedId = Number(assignedUser?.id ?? 0);
        const assignedEmail = String(assignedUser?.email ?? '').trim().toLowerCase();
        const currentUser = context().users.find((usuario: any) => (
          (assignedId > 0 && Number(usuario?.id ?? 0) === assignedId)
          || (assignedEmail && String(usuario?.email ?? '').trim().toLowerCase() === assignedEmail)
        ));
        return context().users.length > 0 ? currentUser : assignedUser;
      })
      .filter((usuario: any) => isActiveWorkflowUserInSector(usuario, sector));
    const assignedUserEmails: string[] = Array.from(new Set<string>(
      assignedUsers.map((usuario: any) => String(usuario?.email ?? '').trim().toLowerCase()).filter(Boolean)
    ));
    if (hasExplicitAssignments && assignedUserEmails.length === 0) {
      console.warn(`[SMTP] E-mail bloqueado para o setor "${sector}": os responsaveis selecionados nao estao ativos ou nao pertencem ao setor da tarefa.`);
      return;
    }
    const sectorRecipients = hasExplicitAssignments ? assignedUserEmails : getWorkflowSectorEmails(sector);
    const hasExplicitSectorSelection = Object.prototype.hasOwnProperty.call(formData, 'notificationSectors');
    const selectedSectors = new Set(
      (Array.isArray(formData.notificationSectors) ? formData.notificationSectors : [])
        .map((item: unknown) => normalizeSectorName(item))
        .filter(Boolean)
    );
    if (!hasExplicitSectorSelection && formData.origem === 'workflow-configuravel') {
      console.info(`[SMTP] E-mail bloqueado para o setor "${sector}": processo anterior sem autorização por setor.`);
      return;
    }
    if (hasExplicitSectorSelection && !selectedSectors.has(normalizeSectorName(sector))) {
      console.info(`[SMTP] E-mail bloqueado para o setor "${sector}" pela configuração do processo.`);
      return;
    }
    const hasExplicitSelection = Object.prototype.hasOwnProperty.call(formData, 'notificationEmails');
    const selectedRecipients = new Set(
      (Array.isArray(formData.notificationEmails) ? formData.notificationEmails : [])
        .map((email: unknown) => String(email ?? '').trim().toLowerCase())
        .filter(Boolean)
    );
    const recipients = hasExplicitAssignments
      ? sectorRecipients
      : hasExplicitSelection
      ? sectorRecipients.filter((email) => selectedRecipients.has(email))
      : sectorRecipients;
    if (recipients.length === 0) {
      console.info(`[SMTP] E-mail não enviado para o setor "${sector}": nenhum destinatário habilitado neste processo.`);
      return;
    }
    const steps = Array.isArray(task.instance?.definition?.steps) ? task.instance.definition.steps : [];
    const currentIndex = steps.findIndex((step: any) => Number(step?.id) === Number(task.step?.id));
    const currentPosition = currentIndex >= 0 ? currentIndex + 1 : 1;
    const totalSteps = steps.length || 1;
    const progressPercent = Math.max(5, Math.min(100, Math.round((currentPosition / totalSteps) * 100)));
    const history = Array.isArray(formData.history) ? formData.history : [];
    const latestHistory = history.length > 1 ? history[history.length - 1] : undefined;
    const requester = task.instance?.solicitante ?? {};
    const requesterName = requester?.nome ?? requester?.name ?? formData?.criadoPor ?? 'Não informado';
    const requesterEmail = requester?.email ?? '';
    const description = formData?.descricao || task.instance?.definition?.descricao || 'Nenhuma descrição adicional informada.';
    const dueAt = task.dueAt ? new Date(task.dueAt).toLocaleString('pt-BR') : 'Não informado';
    const createdAt = task.instance?.startedAt || task.instance?.createdAt;
    const startedAt = createdAt ? new Date(createdAt).toLocaleString('pt-BR') : 'Não informado';
    const latestComment = latestHistory?.comment ? String(latestHistory.comment) : '';
    const latestActor = latestHistory?.actor ? String(latestHistory.actor) : '';
    const latestStep = latestHistory?.step ? String(latestHistory.step) : '';
    const taskUrl = `${APP_PUBLIC_URL}/?modulo=workflows&processo=${encodeURIComponent(String(task.instance.id))}`;

    try {
      await smtpTransport.sendMail({
        from: SMTP_FROM,
        to: recipients,
        subject: `[EVEHX] Ação necessária · ${task.step?.nome ?? 'Atividade'} · Processo #${task.instance?.id}`,
        text: [
          'NOVA TAREFA ATRIBUÍDA AO SEU SETOR',
          '',
          `Processo: #${task.instance?.id} — ${task.instance?.titulo}`,
          `Tarefa: ${task.step?.nome}`,
          `Setor responsável: ${sector}`,
          `Solicitante: ${requesterName}${requesterEmail ? ` <${requesterEmail}>` : ''}`,
          `Iniciado em: ${startedAt}`,
          `Prazo: ${dueAt}`,
          `Progresso: etapa ${currentPosition} de ${totalSteps}`,
          '',
          `Descrição: ${description}`,
          ...(latestComment ? ['', `Último registro (${latestStep}): ${latestComment}`, latestActor ? `Registrado por: ${latestActor}` : ''] : []),
          '',
          `Acesse a tarefa: ${taskUrl}`,
          '',
          'Mensagem automática do sistema EVEHX. Não responda a este e-mail.'
        ].join('\n'),
        html: `<div style="margin:0;background:#f1f5f9;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#172033">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
            <tr>
              <td style="background:#0f172a;padding:24px 30px">
                <table role="presentation" width="100%"><tr>
                  <td><div style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:.5px">EVEHX</div><div style="font-size:11px;color:#94a3b8;margin-top:3px;text-transform:uppercase;letter-spacing:1.5px">Gestão de fluxos de trabalho</div></td>
                  <td align="right"><span style="display:inline-block;background:#e0f2fe;color:#0369a1;border-radius:999px;padding:6px 11px;font-size:11px;font-weight:700">AÇÃO NECESSÁRIA</span></td>
                </tr></table>
              </td>
            </tr>
            <tr><td style="padding:30px">
              <div style="font-size:12px;font-weight:700;color:#0284c7;text-transform:uppercase;letter-spacing:1px">Nova tarefa para ${escapeHtml(sector)}</div>
              <h1 style="font-size:23px;line-height:1.3;margin:7px 0 8px;color:#0f172a">${escapeHtml(task.step?.nome ?? 'Atividade')}</h1>
              <p style="font-size:14px;color:#64748b;margin:0 0 24px">O processo chegou à vez do seu setor e aguarda atendimento.</p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px">
                <tr><td style="padding:18px 20px">
                  <div style="font-size:10px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:1px">Processo #${escapeHtml(task.instance?.id)}</div>
                  <div style="font-size:17px;font-weight:700;color:#0f172a;margin-top:4px">${escapeHtml(task.instance?.titulo)}</div>
                </td></tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px">
                <tr>
                  <td width="50%" valign="top" style="padding:0 8px 12px 0"><div style="border:1px solid #e2e8f0;border-radius:9px;padding:13px"><div style="font-size:10px;color:#94a3b8;text-transform:uppercase;font-weight:700">Setor responsável</div><div style="font-size:13px;font-weight:700;margin-top:4px">${escapeHtml(sector)}</div></div></td>
                  <td width="50%" valign="top" style="padding:0 0 12px 8px"><div style="border:1px solid #e2e8f0;border-radius:9px;padding:13px"><div style="font-size:10px;color:#94a3b8;text-transform:uppercase;font-weight:700">Prazo</div><div style="font-size:13px;font-weight:700;margin-top:4px;color:#b45309">${escapeHtml(dueAt)}</div></div></td>
                </tr>
                <tr>
                  <td width="50%" valign="top" style="padding:0 8px 0 0"><div style="border:1px solid #e2e8f0;border-radius:9px;padding:13px"><div style="font-size:10px;color:#94a3b8;text-transform:uppercase;font-weight:700">Solicitante</div><div style="font-size:13px;font-weight:700;margin-top:4px">${escapeHtml(requesterName)}</div>${requesterEmail ? `<div style="font-size:11px;color:#64748b;margin-top:2px">${escapeHtml(requesterEmail)}</div>` : ''}</div></td>
                  <td width="50%" valign="top" style="padding:0 0 0 8px"><div style="border:1px solid #e2e8f0;border-radius:9px;padding:13px"><div style="font-size:10px;color:#94a3b8;text-transform:uppercase;font-weight:700">Processo iniciado</div><div style="font-size:13px;font-weight:700;margin-top:4px">${escapeHtml(startedAt)}</div></div></td>
                </tr>
              </table>

              <div style="margin-top:23px"><table role="presentation" width="100%"><tr><td style="font-size:12px;font-weight:700;color:#334155">Progresso do processo</td><td align="right" style="font-size:12px;color:#64748b">Etapa ${currentPosition} de ${totalSteps}</td></tr></table>
                <div style="height:8px;background:#e2e8f0;border-radius:999px;margin-top:8px;overflow:hidden"><div style="height:8px;width:${progressPercent}%;background:#0ea5e9;border-radius:999px"></div></div>
              </div>

              <div style="margin-top:23px"><div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.8px">Descrição e instruções</div><div style="margin-top:8px;background:#f8fafc;border-left:4px solid #38bdf8;padding:13px 15px;font-size:13px;line-height:1.6;color:#334155;white-space:pre-line">${escapeHtml(description)}</div></div>

              ${latestComment ? `<div style="margin-top:20px"><div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.8px">Último registro — ${escapeHtml(latestStep)}</div><div style="margin-top:8px;border:1px solid #e2e8f0;border-radius:9px;padding:13px 15px;font-size:13px;line-height:1.6;color:#334155">${escapeHtml(latestComment)}${latestActor ? `<div style="font-size:11px;color:#94a3b8;margin-top:7px">Registrado por ${escapeHtml(latestActor)}</div>` : ''}</div></div>` : ''}

              <div style="margin-top:28px;text-align:center"><a href="${escapeHtml(taskUrl)}" style="display:inline-block;background:#0284c7;color:#ffffff;padding:13px 22px;border-radius:9px;text-decoration:none;font-size:14px;font-weight:700">Abrir tarefa no EVEHX</a></div>
              <p style="margin:18px 0 0;text-align:center;font-size:11px;color:#94a3b8">Se o botão não abrir, acesse: <a href="${escapeHtml(taskUrl)}" style="color:#0284c7">${escapeHtml(taskUrl)}</a></p>
            </td></tr>
            <tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:17px 30px;text-align:center;font-size:10px;line-height:1.5;color:#94a3b8">Mensagem automática enviada pelo EVEHX. Não responda a este e-mail.<br>As ações e comentários devem ser registrados no próprio processo para manter a rastreabilidade.</td></tr>
          </table>
        </div>`
      });
      console.log(`[SMTP] Aviso do processo #${task.instance.id} enviado para ${recipients.join(', ')}.`);
    } catch (error) {
      console.error(`[SMTP] Falha ao avisar o setor "${sector}":`, error);
    }
  };

  const mergeLocalWorkflowOverrides = (pathName: string, data: any) => {
    if (!Array.isArray(data)) return data;
    if (pathName.endsWith('/instances')) {
      return data.map((instance: any) => {
        const override = fallbackWorkflowInstances.find((item: any) => item?._localReviewOverride && Number(item.id) === Number(instance?.id));
        return override ? { ...instance, ...override, _localReviewOverride: undefined } : instance;
      });
    }
    if (pathName.endsWith('/tasks')) {
      return data.map((task: any) => {
        const override = fallbackWorkflowTasks.find((item: any) => item?._localReviewOverride && Number(item.id) === Number(task?.id));
        return override ? { ...task, ...serializeWorkflowTask(override), instance: override.instance, _localReviewOverride: undefined } : task;
      });
    }
    return data;
  };

  const handleWorkflowProxy = async (req: express.Request, res: express.Response) => {
    const targetPath = req.path.replace(/^\/api/, '');
    const proxyRes = WORKFLOW_BACKEND_ENABLED ? await tryProxyRequest(req, targetPath, {
      hasBody: ['POST', 'PUT', 'PATCH'].includes(req.method),
      method: req.method,
      optional: true,
      timeoutMs: 900
    }) : null;

    if (proxyRes) {
      const fallbackData = getFallbackWorkflowData(targetPath);
      if (req.method === 'GET' && (proxyRes.status >= 400 || isHtmlPayload(proxyRes.data)) && fallbackData) {
        return res.status(200).json(filterWorkflowDataForRequest(req, targetPath, fallbackData));
      }

      if (proxyRes.status < 400 && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        broadcastRealtime('workflows', req.method.toLowerCase(), getRequestClientId(req));
      }
      const responseData = req.method === 'GET' ? mergeLocalWorkflowOverrides(targetPath, proxyRes.data) : proxyRes.data;
      return res.status(proxyRes.status).json(filterWorkflowDataForRequest(req, targetPath, responseData));
    }

    const fallbackData = getFallbackWorkflowData(targetPath);
    if (req.method === 'GET' && fallbackData) {
      return res.status(200).json(filterWorkflowDataForRequest(req, targetPath, fallbackData));
    }

    return res.status(503).json({ error: 'API externa indisponivel. Verifique a conexao com o backend.' });
  };

  const handleSaveWorkflowDefinition = async (req: express.Request, res: express.Response) => {
    if (!isStaffRequest(req)) {
      return res.status(403).json({ error: 'Somente tecnicos e administradores podem configurar fluxos.' });
    }
    const proxyRes = WORKFLOW_BACKEND_ENABLED
      ? await tryProxyRequest(req, '/workflows/definitions', { hasBody: true, method: 'POST', optional: true, timeoutMs: 900 })
      : null;
    if (proxyRes && proxyRes.status < 400 && !isHtmlPayload(proxyRes.data)) {
      broadcastRealtime('workflows', 'definition', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    const stepNames = Array.isArray(req.body?.steps)
      ? req.body.steps
      : String(req.body?.etapas ?? '').split('\n');
    const workflowName = String(req.body?.nome ?? req.body?.name ?? '').trim();
    const validStepNames = stepNames.filter((step: any) => String(typeof step === 'string' ? step : step?.nome ?? step?.name ?? '').trim());
    if (!workflowName) {
      return res.status(400).json({ error: 'Informe o nome do fluxo.' });
    }
    if (validStepNames.length < 1) {
      return res.status(400).json({ error: 'Informe pelo menos uma etapa para o fluxo.' });
    }
    const definition = createWorkflowDefinition(
      workflowName,
      validStepNames,
      getNextWorkflowId(fallbackWorkflowDefinitions)
    );
    definition.descricao = String(req.body?.descricao ?? req.body?.description ?? definition.descricao ?? '').trim();
    definition.instrucoes = definition.descricao;
    fallbackWorkflowDefinitions.push(definition);
    await persistWorkflowStore();
    broadcastRealtime('workflows', 'definition', getRequestClientId(req));
    return res.status(201).json(definition);
  };

  const handleGetWorkflowSectors = async (req: express.Request, res: express.Response) => {
    if (context().users.length === 0 && isStaffRequest(req)) {
      const proxyRes = await tryProxyRequest(req, '/usuarios/workflow-directory', { method: 'GET', optional: true, timeoutMs: 900 });
      if (proxyRes && Array.isArray(proxyRes.data)) {
        context().users = withUsuariosStatus(proxyRes.data);
      }
    }

    const userSectors = context().users
        .map((usuario: any) => String(usuario?.setor ?? usuario?.cargo ?? '').trim())
        .filter(Boolean);
    const workflowSectors = fallbackWorkflowDefinitions.flatMap((definition: any) => (
      Array.isArray(definition?.steps)
        ? definition.steps.map((step: any) => String(step?.responsavelValor ?? step?.nome ?? '').trim())
        : []
    )).filter(Boolean);
    const fallbackSectors = ['TI', 'Financeiro', 'Compras', 'RH', 'Juridico', 'Administrador'];
    const sectors = Array.from(new Set([
      ...fallbackSectors,
      ...workflowSectors,
      ...userSectors
    ]))
      .filter((sector) => normalizeSectorName(sector) !== 'patrimonio')
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));

    return res.status(200).json(sectors);
  };

  const handleGetWorkflowUsers = async (req: express.Request, res: express.Response) => {
    if (context().users.length === 0 && isStaffRequest(req)) {
      const proxyRes = await tryProxyRequest(req, '/usuarios/workflow-directory', { method: 'GET', optional: true, timeoutMs: 900 });
      if (proxyRes && Array.isArray(proxyRes.data)) {
        context().users = withUsuariosStatus(proxyRes.data);
      }
    }

    return res.status(200).json(
      context().users
        .filter((usuario: any) => normalizeUsuarioAtivo(usuario))
        .map((usuario: any) => ({
          id: Number(usuario?.id ?? 0),
          nome: String(usuario?.nome ?? usuario?.name ?? usuario?.email ?? 'Usuario'),
          email: String(usuario?.email ?? '').trim().toLowerCase(),
          setor: String(usuario?.setor ?? usuario?.cargo ?? '').trim(),
          cargo: String(usuario?.cargo ?? usuario?.setor ?? '').trim(),
          role: normalizeUserRole(usuario),
          ativo: true
        }))
        .filter((usuario: any) => usuario.id > 0 && usuario.email)
        .sort((left: any, right: any) => left.nome.localeCompare(right.nome, 'pt-BR'))
    );
  };

  const handleStartFallbackWorkflow = async (req: express.Request, res: express.Response) => {
    if (!isStaffRequest(req)) {
      return res.status(403).json({ error: 'Somente tecnicos e administradores podem criar processos.' });
    }
    const proxyRes = WORKFLOW_BACKEND_ENABLED
      ? await tryProxyRequest(req, '/workflows/instances', { hasBody: true, method: 'POST', optional: true, timeoutMs: 900 })
      : null;
    if (proxyRes && proxyRes.status < 400 && !isHtmlPayload(proxyRes.data)) {
      broadcastRealtime('workflows', 'post', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    const now = new Date().toISOString();
    const id = getNextWorkflowId(fallbackWorkflowInstances);
    const requesterId = Number(req.body?.requesterId ?? 0);
    // Hydrate the directory before resolving the requester.  On a fresh
    // server process the in-memory directory is empty, which used to make a
    // process silently inherit the staff member who created it instead of the
    // selected requester.
    if (context().users.length === 0) {
      const usuariosProxy = await tryProxyRequest(req, '/usuarios/workflow-directory', { method: 'GET', optional: true, timeoutMs: 900 });
      if (usuariosProxy && Array.isArray(usuariosProxy.data)) {
        context().users = withUsuariosStatus(usuariosProxy.data);
      }
    }
    const solicitante = context().users.find((usuario: any) => Number(usuario?.id ?? 0) === requesterId)
      || getRequestUser(req);
    const definition = fallbackWorkflowDefinitions.find((item: any) => item.chave === req.body?.definitionKey)
      || fallbackWorkflowDefinitions[0];
    const firstStep = definition.steps?.[0];
    const notificationEmails = getWorkflowNotificationEmails(req.body?.formData?.notificationEmails);
    const requestedStepAssignees = Array.isArray(req.body?.formData?.stepAssignees)
      ? req.body.formData.stepAssignees
      : [];
    const requestedStepDueDates = Array.isArray(req.body?.formData?.stepDueDates)
      ? req.body.formData.stepDueDates
      : [];
    const invalidAssignmentStep = (definition.steps ?? []).find((step: any) => {
      const requestedAssignee = requestedStepAssignees.find((item: any) => Number(item?.stepId ?? 0) === Number(step?.id ?? 0));
      const requestedUserIds = new Set(
        (Array.isArray(requestedAssignee?.userIds) ? requestedAssignee.userIds : [])
          .map((id: unknown) => Number(id))
          .filter((id: number) => id > 0)
      );
      return requestedUserIds.size === 0 || !Array.from(requestedUserIds).every((userId) => (
        context().users.some((usuario: any) => (
          Number(usuario?.id ?? 0) === userId
          && isActiveWorkflowUserInSector(usuario, step?.responsavelValor || step?.nome)
        ))
      ));
    });
    if (invalidAssignmentStep) {
      const stepSector = String(invalidAssignmentStep?.responsavelValor || invalidAssignmentStep?.nome || '').trim();
      return res.status(400).json({
        error: `Selecione somente usuarios ativos do setor "${stepSector}" para a etapa "${invalidAssignmentStep.nome}".`
      });
    }
    let previousDueAt = Date.now();
    for (const step of definition.steps ?? []) {
      const requestedDueDate = requestedStepDueDates.find((item: any) => Number(item?.stepId ?? 0) === Number(step?.id ?? 0));
      const dueAt = new Date(String(requestedDueDate?.dueAt ?? '')).getTime();
      if (!Number.isFinite(dueAt) || dueAt <= Date.now()) {
        return res.status(400).json({ error: `Informe uma data futura para entrega da etapa "${step.nome}".` });
      }
      if (dueAt < previousDueAt) {
        return res.status(400).json({ error: `O prazo da etapa "${step.nome}" nao pode ser anterior ao prazo da etapa anterior.` });
      }
      previousDueAt = dueAt;
    }
    const notificationSectors = Array.from(new Set(
      (Array.isArray(req.body?.formData?.notificationSectors) ? req.body.formData.notificationSectors : [])
        .map((sector: unknown) => String(sector ?? '').trim())
        .filter(Boolean)
    ));
    const stepStatuses = Object.fromEntries((definition.steps ?? []).map((step: any, index: number) => [
      getWorkflowStepKey(step, index),
      index === 0 ? 'PENDENTE' : 'AGUARDANDO'
    ]));
    const instance = {
      id,
      definition,
      currentStep: firstStep,
      solicitante: solicitante ? withUsuarioStatus(solicitante) : undefined,
      createdBy: withUsuarioStatus(getRequestUser(req)),
      requesterId,
      titulo: String(req.body?.titulo ?? 'Solicitacao de computador').trim(),
      businessKey: req.body?.businessKey,
      status: 'EM_ANDAMENTO',
      formDataJson: JSON.stringify({
        ...(req.body?.formData ?? {}),
        requesterEmail: String(solicitante?.email ?? '').trim().toLowerCase() || undefined,
        requesterNome: String(solicitante?.nome ?? '').trim() || undefined,
        notificationEmails,
        notificationSectors,
        stepStatuses,
        history: [{
          action: 'Processo criado',
          step: 'Solicitante',
          comment: String(req.body?.formData?.descricao ?? '').trim() || `Enviado para ${firstStep?.responsavelValor ?? firstStep?.nome ?? 'primeiro setor'}`,
          attachmentName: req.body?.formData?.initialAttachmentName,
          attachmentData: req.body?.formData?.initialAttachmentData,
          at: now,
          actor: getRequestEmail(req)
        }]
      }),
      startedAt: now,
      createdAt: now,
      updatedAt: now
    };
    const createdTasks = (definition.steps ?? []).map((step: any, index: number) => {
      const requestedAssignee = requestedStepAssignees.find((item: any) => (
        Number(item?.stepId ?? 0) === Number(step?.id ?? 0)
      ));
      const requestedUserIds = new Set(
        (Array.isArray(requestedAssignee?.userIds) ? requestedAssignee.userIds : [])
          .map((userId: unknown) => Number(userId))
          .filter((userId: number) => userId > 0)
      );
      const assignedUsers = context().users
        .filter((usuario: any) => (
          requestedUserIds.has(Number(usuario?.id ?? 0))
          && isActiveWorkflowUserInSector(usuario, step?.responsavelValor || step?.nome)
        ))
        .map(withUsuarioStatus);
      const requestedDueDate = requestedStepDueDates.find((item: any) => (
        Number(item?.stepId ?? 0) === Number(step?.id ?? 0)
      ));
      return {
      id: getNextWorkflowId(fallbackWorkflowTasks) + index,
      instance,
      step,
      status: index === 0 ? 'PENDENTE' : 'AGUARDANDO',
      assignedUser: assignedUsers[0],
      assignedUsers,
      assignedGroup: step?.responsavelValor ?? step?.nome,
      dueAt: new Date(String(requestedDueDate?.dueAt)).toISOString(),
      createdAt: now,
      updatedAt: now
      };
    });
    fallbackWorkflowInstances.push(instance);
    fallbackWorkflowTasks.push(...createdTasks);
    await persistWorkflowStore();
    await sendWorkflowAssignmentEmail(createdTasks[0]);
    broadcastRealtime('workflows', 'post', getRequestClientId(req));
    return res.status(201).json(instance);
  };

  const handleFallbackWorkflowTaskAction = async (req: express.Request, res: express.Response) => {
    const taskId = Number(req.params.taskId);
    const proxyRes = WORKFLOW_BACKEND_ENABLED
      ? await tryProxyRequest(req, `/workflows/tasks/${taskId}/actions`, { hasBody: true, method: 'POST', optional: true, timeoutMs: 900 })
      : null;
    if (proxyRes && proxyRes.status < 400 && !isHtmlPayload(proxyRes.data)) {
      broadcastRealtime('workflows', 'post', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }

    const task = fallbackWorkflowTasks.find((item: any) => Number(item?.id ?? 0) === taskId);
    if (!task) {
      return res.status(404).json({ error: 'Tarefa do workflow nao encontrada.' });
    }

    if (!isTaskVisibleForRequest(req, task)) {
      return res.status(403).json({ error: 'Esta etapa pertence a outro setor.' });
    }

    if (['CONCLUIDO', 'CONCLUIDA', 'REPROVADO', 'CANCELADO'].includes(String(task.status))) {
      return res.status(200).json(task);
    }

    if (Number(task?.instance?.currentStep?.id ?? 0) !== Number(task?.step?.id ?? 0)) {
      return res.status(409).json({ error: 'Esta etapa ainda nao esta em andamento neste processo.' });
    }

    const now = new Date().toISOString();
    const action = String(req.body?.action ?? '').trim().toUpperCase() || 'CONCLUIR';
    const actionComment = String(req.body?.comment ?? '').trim();
    const isProcessCreator = isStaffRequest(req) && isInstanceCreatorForRequest(req, task.instance);
    const actionUser = withUsuarioStatus(getRequestUser(req));
    const actionUserId = Number(actionUser?.id ?? 0);
    const actionUserEmail = String(actionUser?.email ?? '').trim().toLowerCase();
    const claimedUserId = Number(task?.claimedBy?.id ?? 0);
    const claimedEmail = String(task?.claimedBy?.email ?? '').trim().toLowerCase();
    const isClaimOwner = (actionUserId > 0 && claimedUserId === actionUserId)
      || (!!actionUserEmail && !!claimedEmail && actionUserEmail === claimedEmail);
    if ((claimedUserId > 0 || claimedEmail) && !isClaimOwner && !isAdminRequest(req) && !isProcessCreator) {
      return res.status(409).json({ error: `Esta tarefa ja foi assumida por ${task.claimedBy?.nome ?? 'outro usuario'}.` });
    }
    if (!isStaffRequest(req) && !isProcessCreator && !['INICIAR', 'CONCLUIR'].includes(action)) {
      return res.status(403).json({ error: 'Usuario comum pode apenas iniciar e concluir suas tarefas atribuidas.' });
    }
    const allowedActions = new Set(
      task.status === 'PENDENTE'
        ? ['INICIAR', 'REPROVAR', 'CANCELAR']
        : ['CONCLUIR', 'DEVOLVER', 'REPROVAR', 'CANCELAR']
    );
    if (!allowedActions.has(action)) {
      return res.status(409).json({ error: `A acao ${action} nao e permitida para uma tarefa ${task.status}.` });
    }
    if (action === 'CONCLUIR' && !actionComment) {
      return res.status(400).json({ error: 'Informe o que foi realizado antes de encaminhar a tarefa ao proximo setor.' });
    }
    task.acaoExecutada = action;
    task.comentario = actionComment || undefined;
    task.updatedAt = now;
    const formData = (() => {
      try {
        return task.instance.formDataJson ? JSON.parse(task.instance.formDataJson) : {};
      } catch {
        return {};
      }
    })();
    const history = Array.isArray(formData.history) ? formData.history : [];
    history.push({
      action,
      step: task.step?.nome,
      comment: task.comentario,
      attachmentName: req.body?.attachmentName,
      attachmentData: req.body?.attachmentData,
      at: now,
      actor: getRequestEmail(req)
    });
    const stepStatuses = { ...(formData.stepStatuses ?? {}) };
    const steps = task.instance.definition?.steps ?? [];
    const currentIndex = steps.findIndex((step: any) => Number(step.id) === Number(task.step?.id));
    if (currentIndex < 0) {
      return res.status(409).json({ error: 'A etapa atual nao pertence a definicao deste processo.' });
    }
    const previousSteps = steps.slice(0, currentIndex);
    const previousTasksCompleted = previousSteps.every((step: any) => {
      const previousTask = fallbackWorkflowTasks.find((item: any) => (
        Number(item?.instance?.id) === Number(task.instance?.id)
        && Number(item?.step?.id) === Number(step?.id)
      ));
      return previousTask && ['CONCLUIDO', 'CONCLUIDA'].includes(String(previousTask.status));
    });
    if (!previousTasksCompleted) {
      return res.status(409).json({ error: 'Conclua as etapas anteriores antes de executar esta tarefa.' });
    }
    const nextStep = steps[currentIndex + 1];
    const currentStepKey = getWorkflowStepKey(task.step, currentIndex);
    const nextStepKey = nextStep ? getWorkflowStepKey(nextStep, currentIndex + 1) : '';
    let taskToNotify: any | undefined;

    if (action === 'INICIAR') {
      task.claimedBy = actionUser;
      task.claimedAt = now;
      task.completedBy = undefined;
      task.status = 'EM_ANDAMENTO';
      stepStatuses[currentStepKey] = 'EM_ANDAMENTO';
    } else if (action === 'CANCELAR') {
      task.completedBy = actionUser;
      task.status = 'CANCELADO';
      task.completedAt = now;
      task.instance.status = 'CANCELADO';
      stepStatuses[currentStepKey] = 'CANCELADO';
      fallbackWorkflowTasks
        .filter((item: any) => Number(item?.instance?.id) === Number(task.instance?.id) && item.id !== task.id && ['AGUARDANDO', 'PENDENTE', 'EM_ANDAMENTO'].includes(String(item.status)))
        .forEach((item: any) => {
          item.status = 'CANCELADO';
          item.completedAt = now;
          item.updatedAt = now;
          const itemIndex = steps.findIndex((step: any) => Number(step.id) === Number(item?.step?.id));
          stepStatuses[getWorkflowStepKey(item.step, itemIndex)] = 'CANCELADO';
        });
    } else if (action === 'REPROVAR') {
      task.completedBy = actionUser;
      task.status = 'REPROVADO';
      task.completedAt = now;
      task.instance.status = 'REPROVADO';
      stepStatuses[currentStepKey] = 'REPROVADO';
      fallbackWorkflowTasks
        .filter((item: any) => Number(item?.instance?.id) === Number(task.instance?.id) && item.id !== task.id && ['AGUARDANDO', 'PENDENTE', 'EM_ANDAMENTO'].includes(String(item.status)))
        .forEach((item: any) => {
          item.status = 'CANCELADO';
          item.completedAt = now;
          item.updatedAt = now;
          const itemIndex = steps.findIndex((step: any) => Number(step.id) === Number(item?.step?.id));
          stepStatuses[getWorkflowStepKey(item.step, itemIndex)] = 'CANCELADO';
        });
    } else if (action === 'DEVOLVER') {
      task.status = 'PENDENTE';
      task.claimedBy = undefined;
      task.claimedAt = undefined;
      stepStatuses[currentStepKey] = 'PENDENTE';
    } else if (nextStep) {
      task.completedBy = actionUser;
      task.status = 'CONCLUIDO';
      task.completedAt = now;
      stepStatuses[currentStepKey] = 'CONCLUIDO';
      stepStatuses[nextStepKey] = 'PENDENTE';
      task.instance.currentStep = nextStep;
      const nextTask = fallbackWorkflowTasks.find((item: any) => (
        Number(item?.instance?.id) === Number(task.instance?.id)
        && Number(item?.step?.id) === Number(nextStep?.id)
      ));
      if (nextTask) {
        nextTask.status = 'PENDENTE';
        nextTask.dueAt ??= new Date(Date.now() + Number(nextStep?.prazoHoras ?? 24) * 60 * 60 * 1000).toISOString();
        nextTask.updatedAt = now;
        taskToNotify = nextTask;
      }
    } else {
      task.completedBy = actionUser;
      task.status = 'CONCLUIDO';
      task.completedAt = now;
      stepStatuses[currentStepKey] = 'CONCLUIDO';
      task.instance.status = 'AGUARDANDO_REVISAO';
      task.instance.finishedAt = undefined;
    }

    task.instance.formDataJson = JSON.stringify({ ...formData, stepStatuses, history });
    task.instance.updatedAt = now;
    await persistWorkflowStore();
    if (taskToNotify) {
      await sendWorkflowAssignmentEmail(taskToNotify);
    }
    broadcastRealtime('workflows', 'post', getRequestClientId(req));
    return res.status(200).json(task);
  };

  const handleFallbackWorkflowReview = async (req: express.Request, res: express.Response) => {
    if (!isStaffRequest(req)) {
      return res.status(403).json({ error: 'Somente tecnicos e administradores podem revisar processos.' });
    }
    const instanceId = Number(req.params.instanceId);
    const proxyRes = WORKFLOW_BACKEND_ENABLED
      ? await tryProxyRequest(req, `/workflows/instances/${instanceId}/review`, { hasBody: true, method: 'POST', optional: true, timeoutMs: 900 })
      : null;
    if (proxyRes && proxyRes.status < 400 && !isHtmlPayload(proxyRes.data)) {
      broadcastRealtime('workflows', 'review', getRequestClientId(req));
      return res.status(proxyRes.status).json(proxyRes.data);
    }
    let instance = fallbackWorkflowInstances.find((item: any) => Number(item?.id ?? 0) === instanceId);
    if (!instance && WORKFLOW_BACKEND_ENABLED) {
      const [instancesRes, tasksRes] = await Promise.all([
        tryProxyRequest(req, '/workflows/instances', { method: 'GET', optional: true, timeoutMs: 1200 }),
        tryProxyRequest(req, '/workflows/tasks', { method: 'GET', optional: true, timeoutMs: 1200 })
      ]);
      const externalInstance = Array.isArray(instancesRes?.data)
        ? instancesRes.data.find((item: any) => Number(item?.id ?? 0) === instanceId)
        : undefined;
      if (externalInstance) {
        instance = { ...externalInstance, _localReviewOverride: true };
        fallbackWorkflowInstances.push(instance);
        const externalTasks = Array.isArray(tasksRes?.data)
          ? tasksRes.data.filter((task: any) => Number(task?.instance?.id ?? task?.instanceId ?? 0) === instanceId)
          : [];
        externalTasks.forEach((externalTask: any) => {
          const stepId = Number(externalTask?.step?.id ?? externalTask?.stepId ?? 0);
          const step = instance.definition?.steps?.find((item: any) => Number(item?.id ?? 0) === stepId) ?? externalTask.step;
          fallbackWorkflowTasks.push({ ...externalTask, instance, step, _localReviewOverride: true });
        });
      }
    }
    if (!instance) return res.status(404).json({ error: 'Processo nao encontrado.' });
    if (!isAdminRequest(req) && !isInstanceRequesterForRequest(req, instance)) {
      return res.status(403).json({ error: 'Somente o usuario que iniciou o processo pode fazer a revisao final.' });
    }

    const instanceTasks = fallbackWorkflowTasks.filter((task: any) => Number(task?.instance?.id ?? 0) === instanceId);
    const allCompleted = instanceTasks.length > 0 && instanceTasks.every((task: any) => ['CONCLUIDO', 'CONCLUIDA'].includes(String(task.status)));
    const isLegacyCompletedProcess = instance.status === 'CONCLUIDA';
    if (instance.status !== 'AGUARDANDO_REVISAO' && !allCompleted && !isLegacyCompletedProcess) {
      return res.status(409).json({ error: 'Todas as tarefas precisam ser concluidas antes da revisao final.' });
    }

    const action = String(req.body?.action ?? '').trim().toUpperCase();
    if (!['APROVAR', 'REPROVAR', 'DEVOLVER'].includes(action)) {
      return res.status(400).json({ error: 'Acao de revisao invalida.' });
    }
    const now = new Date().toISOString();
    let formData: any = {};
    try { formData = instance.formDataJson ? JSON.parse(instance.formDataJson) : {}; } catch { formData = {}; }
    const history = Array.isArray(formData.history) ? formData.history : [];
    history.push({ action: `REVISAO_${action}`, step: 'Analise final do solicitante', comment: String(req.body?.comment ?? '').trim() || undefined, at: now, actor: getRequestEmail(req) });

    if (action === 'APROVAR') {
      instance.status = 'CONCLUIDA';
      instance.finishedAt = now;
    } else if (action === 'REPROVAR') {
      instance.status = 'REPROVADO';
      instance.finishedAt = now;
    } else {
      const lastTask = [...instanceTasks].sort((a: any, b: any) => Number(b?.step?.ordem ?? b?.step?.id ?? 0) - Number(a?.step?.ordem ?? a?.step?.id ?? 0))[0];
      if (!lastTask) return res.status(409).json({ error: 'Nao ha tarefa para devolver.' });
      lastTask.status = 'PENDENTE';
      lastTask.claimedBy = undefined;
      lastTask.claimedAt = undefined;
      lastTask.completedAt = undefined;
      lastTask.dueAt ??= new Date(Date.now() + Number(lastTask.step?.prazoHoras ?? 24) * 60 * 60 * 1000).toISOString();
      lastTask.updatedAt = now;
      instance.currentStep = lastTask.step;
      instance.status = 'EM_ANDAMENTO';
      instance.finishedAt = undefined;
      const steps = instance.definition?.steps ?? [];
      const index = steps.findIndex((step: any) => Number(step.id) === Number(lastTask.step?.id));
      formData.stepStatuses = { ...(formData.stepStatuses ?? {}), [getWorkflowStepKey(lastTask.step, index)]: 'PENDENTE' };
    }
    instance.formDataJson = JSON.stringify({ ...formData, history, finalReview: action === 'DEVOLVER' ? undefined : { action, comment: req.body?.comment, at: now, actor: getRequestEmail(req) } });
    instance.updatedAt = now;
    await persistWorkflowStore();
    if (action === 'DEVOLVER') {
      const returnedTask = instanceTasks.find((task: any) => Number(task?.step?.id) === Number(instance.currentStep?.id));
      if (returnedTask) await sendWorkflowAssignmentEmail(returnedTask);
    }
    broadcastRealtime('workflows', 'review', getRequestClientId(req));
    return res.status(200).json(instance);
  };

  const handleDeleteWorkflowInstance = async (req: express.Request, res: express.Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({ error: 'Somente administradores podem excluir processos permanentemente.' });
    }

    const instanceId = Number(req.params.instanceId);
    if (!Number.isInteger(instanceId) || instanceId <= 0) {
      return res.status(400).json({ error: 'Identificador do processo inválido.' });
    }

    const instanceIndex = fallbackWorkflowInstances.findIndex((item: any) => Number(item?.id) === instanceId);
    if (instanceIndex < 0) {
      return res.status(404).json({ error: 'Processo não encontrado.' });
    }

    const removedInstance = fallbackWorkflowInstances[instanceIndex];
    const removedTasks = fallbackWorkflowTasks.filter((task: any) => Number(task?.instance?.id ?? task?.instanceId) === instanceId);
    fallbackWorkflowInstances.splice(instanceIndex, 1);
    for (let index = fallbackWorkflowTasks.length - 1; index >= 0; index -= 1) {
      if (Number(fallbackWorkflowTasks[index]?.instance?.id ?? fallbackWorkflowTasks[index]?.instanceId) === instanceId) {
        fallbackWorkflowTasks.splice(index, 1);
      }
    }

    try {
      await persistWorkflowStore();
    } catch (error) {
      fallbackWorkflowInstances.splice(instanceIndex, 0, removedInstance);
      fallbackWorkflowTasks.push(...removedTasks);
      console.error(`[Workflows] Falha ao excluir o processo #${instanceId} no PostgreSQL.`, error);
      return res.status(503).json({ error: 'Não foi possível persistir a exclusão no PostgreSQL.' });
    }

    broadcastRealtime('workflows', 'delete', getRequestClientId(req));
    return res.status(200).json({
      id: instanceId,
      titulo: removedInstance?.titulo,
      tarefasExcluidas: removedTasks.length
    });
  };
  app.get('/api/workflows/definitions', handleWorkflowProxy);
  app.get('/workflows/definitions', handleWorkflowProxy);
  app.post('/api/workflows/definitions', handleSaveWorkflowDefinition);
  app.post('/workflows/definitions', handleSaveWorkflowDefinition);
  app.get('/api/workflows/sectors', handleGetWorkflowSectors);
  app.get('/workflows/sectors', handleGetWorkflowSectors);
  app.get('/api/workflows/users', handleGetWorkflowUsers);
  app.get('/workflows/users', handleGetWorkflowUsers);
  app.get('/api/workflows/instances', handleWorkflowProxy);
  app.get('/workflows/instances', handleWorkflowProxy);
  app.post('/api/workflows/instances', handleStartFallbackWorkflow);
  app.post('/workflows/instances', handleStartFallbackWorkflow);
  app.get('/api/workflows/tasks', handleWorkflowProxy);
  app.get('/workflows/tasks', handleWorkflowProxy);
  app.post('/api/workflows/tasks/:taskId/actions', handleFallbackWorkflowTaskAction);
  app.post('/workflows/tasks/:taskId/actions', handleFallbackWorkflowTaskAction);
  app.post('/api/workflows/instances/:instanceId/review', handleFallbackWorkflowReview);
  app.post('/workflows/instances/:instanceId/review', handleFallbackWorkflowReview);
  app.delete('/api/workflows/instances/:instanceId', handleDeleteWorkflowInstance);
  app.delete('/workflows/instances/:instanceId', handleDeleteWorkflowInstance);

  // Keep the transparent proxy as the last workflow route. Express evaluates
  // middleware in registration order; placing this before the handlers above
  // bypassed their permission checks and fallbacks (notably /users and /sectors).
  app.use(['/api/workflows', '/workflows'], async (req, res) => {
    const workflowTarget = req.originalUrl.replace(/^\/api/, '');
    const result = await tryProxyRequest(req, workflowTarget, {
      method: req.method,
      hasBody: ['POST', 'PUT', 'PATCH'].includes(req.method),
      timeoutMs: 15000
    });
    if (!result) return res.status(503).json({error: 'Serviço de processos indisponível. Tente novamente.'});
    if (result.status < 400 && req.method !== 'GET') broadcastRealtime('workflows', 'updated', getRequestClientId(req));
    return res.status(result.status).json(result.data);
  });

  // Proxy transparente da Central Omnichannel para o Spring Boot.
  // Mantém as credenciais somente no backend e funciona no Servidor e no Cliente Tauri.
  app.use('/api/omnichannel', async (req, res) => {
    const proxyRes = await tryProxyRequest(req, req.originalUrl, {
      hasBody: ['POST', 'PUT', 'PATCH'].includes(req.method),
      method: req.method,
      timeoutMs: 20000
    });
    if (!proxyRes) {
      return res.status(503).json({ error: 'O serviço Omnichannel está indisponível no servidor.' });
    }
    return res.status(proxyRes.status).json(proxyRes.data);
  });

  // URLs públicas por empresa: https://whacri.com/{empresa}/api/omnichannel/webhooks/...
  app.use('/:empresaSlug/api/omnichannel/webhooks', async (req, res) => {
    const empresaSlug = String(req.params.empresaSlug || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(empresaSlug)) {
      return res.status(400).json({ error: 'Identificador da empresa inválido.' });
    }

    const publicPrefix = `/${empresaSlug}/api/omnichannel/webhooks`;
    const suffixWithQuery = req.originalUrl.slice(publicPrefix.length);
    const targetUrl = `${resolveSpringBootUrl(req)}/public/omnichannel/webhooks/${empresaSlug}${suffixWithQuery}`;
    const headers: Record<string, string> = {
      'Content-Type': String(req.headers['content-type'] || 'application/json'),
      'X-Request-Id': String(res.getHeader('X-Request-Id') || '')
    };
    const metaSignature = req.headers['x-hub-signature-256'];
    if (typeof metaSignature === 'string') headers['X-Hub-Signature-256'] = metaSignature;

    try {
      const rawBody = (req as express.Request & { rawBody?: string }).rawBody;
      const response = await fetch(targetUrl, {
        method: req.method,
        headers,
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : (rawBody ?? JSON.stringify(req.body ?? {}))
      });
      const responseText = await response.text();
      const responseType = response.headers.get('content-type') || '';
      if (responseType.includes('application/json')) {
        return res.status(response.status).json(responseText ? JSON.parse(responseText) : {});
      }
      return res.status(response.status).type(responseType || 'text/plain').send(responseText);
    } catch (error) {
      console.error('webhook_proxy_failed', {supportId:res.getHeader('X-Support-Id')}, error);
      return res.status(503).json({ error: 'O serviço de webhooks está indisponível.' });
    }
  });


  app.use(['/api','/auth'],(_req,res)=>res.status(404).json({code:'RESOURCE_NOT_FOUND'}));

  // Vite para recarga completa
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
  server: {
    middlewareMode: true,
    hmr: { server: httpServer },

    allowedHosts: [
      'app.whacri.com'
    ],

    watch: {
      ignored: [
        '**/.data/**',
        '**/dist/**'
      ]
    }
  },
  appType: 'spa',
});
    app.use(vite.middlewares);
  } else {
    app.use('/assets', express.static(path.join(APP_DIST_DIR, 'assets'), {
      immutable: true,
      maxAge: '1y'
    }));
    app.get('/', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(APP_DIST_DIR, 'index.html'));
    });
    app.use(express.static(APP_DIST_DIR, { maxAge: '5m', index: false }));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(APP_DIST_DIR, 'index.html'));
    });
  }

  app.use(httpErrorHandler);

  httpServer.on('upgrade', (req, socket) => {
    socket.on('error', () => {
      realtimeClients.delete(socket);
      socket.destroy();
    });
    if (new URL(req.url || '/', 'http://localhost').pathname !== '/ws/updates') return;
    // Use the same session parser as HTTP; no credentials in URL or localStorage.
    const expressReq = req as express.Request;
    const responseShim = {getHeader: () => undefined, setHeader: () => {}, writeHead: () => {}, end: () => {}} as any;
    security.sessionMiddleware(expressReq, responseShim, async () => {
    const tenant = new URL(req.url || '/', 'http://localhost').searchParams.get('tenant');
    const expectedOrigin = process.env.APP_PUBLIC_URL || `${SERVER_PROTOCOL}://${req.headers.host}`;
    if (!expressReq.session?.credential || !tenant || tenant !== expressReq.session.tenant || req.headers.origin !== expectedOrigin
        || !expressReq.session.issuedAt || Date.now() - expressReq.session.issuedAt > (expressReq.session.remembered?7*24:8) * 60 * 60 * 1000) { socket.destroy(); return; }
    (socket as any).tenant = tenant;
    (socket as any).sessionId = expressReq.sessionID;
    const authorize=async()=>{
      try {
        await new Promise<void>((resolve,reject)=>expressReq.session.reload(e=>e?reject(e):resolve()));
        if(expressReq.session.tenant!==tenant)return false;
        const verified=await fetch(`${SPRING_BOOT_URL}/auth/me`,{headers:{Authorization:security.sessionCredential(expressReq),'X-WHACRI-Tenant':tenant},signal:AbortSignal.timeout(5000)});
        return verified.ok;
      } catch {return false;}
    };
    (socket as any).authorize=authorize;
    if(!await authorize()){socket.destroy();return;}
    const revocationCheck=setInterval(()=>{void authorize().then(valid=>{if(!valid)socket.destroy();});},15000);
    socket.on('close',()=>clearInterval(revocationCheck));
    const expiry = setTimeout(() => socket.destroy(), 30 * 60 * 1000);
    socket.on('close', () => clearTimeout(expiry));
    const pathname = new URL(req.url || '/', `${SERVER_PROTOCOL}://localhost`).pathname;

    if (pathname !== '/ws/updates') {
      return;
    }

    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const acceptKey = createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');

    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`,
      '',
      ''
    ].join('\r\n'));

    realtimeClients.add(socket);
    sendRealtimeMessage(socket, JSON.stringify({
      type: 'DATA_CHANGED',
      resource: 'connected',
      action: 'open',
      timestamp: new Date().toISOString()
    }));

    socket.on('close', () => realtimeClients.delete(socket));
    socket.on('error', () => realtimeClients.delete(socket));
    });
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Server running on ${SERVER_PROTOCOL}://${HOST}:${PORT}`);
    if (LOCAL_HTTPS_ENABLED) {
      console.log(`Meta Embedded Signup origin: https://localhost:${PORT}`);
    }
    console.log(`Evehx API routes emulated at/and /api/*`);
    console.log(`Realtime WebSocket available at ${WEBSOCKET_PROTOCOL}://localhost:${PORT}/ws/updates`);
  });
}

startServer();
