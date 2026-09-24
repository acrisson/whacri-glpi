import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import type { installSecurity } from "./security";

/** Only this server handles backend session secrets. JSON sent to the browser never contains them. */
export function installSaas(
  app: Express,
  backend: string,
  security: ReturnType<typeof installSecurity>,
) {
  const configuredTimeout = Number(process.env.ACCOUNT_REQUEST_TIMEOUT_MS || 60000);
  if (!Number.isFinite(configuredTimeout) || configuredTimeout < 1000 || configuredTimeout > 90000)
    throw new Error('ACCOUNT_REQUEST_TIMEOUT_MS deve estar entre 1000 e 90000.');
  const allowedPublic = new Set([
    "login",
    "signup",
    "forgot",
    "resend",
    "verify",
    "reset",
  ]);
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Muitas tentativas. Aguarde antes de tentar novamente.",
    },
  });
  security.setLogoutHandler(async (credential) => {
    if (credential.startsWith("Bearer "))
      await fetch(`${backend}/saas/logout`, {
        method: "POST",
        headers: { Authorization: credential },
        signal: AbortSignal.timeout(8000),
      });
  });
  app.post("/api/saas/accounts/:action", limiter, async (req, res) => {
    if (!allowedPublic.has(req.params.action)) return res.sendStatus(404);
    const started = Date.now();
    let stage = 'connect';
    const requestId = String(res.getHeader('X-Request-Id') || '');
    try {
      const response = await fetch(
        `${backend}/public/saas/accounts/${req.params.action}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": req.get("User-Agent") || "Navegador",
            "X-Request-Id": requestId,
          },
          body: JSON.stringify(req.body),
          signal: AbortSignal.timeout(configuredTimeout),
        },
      );
      stage = 'response';
      const data = await response.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new SyntaxError('Invalid API response');
      stage = 'session';
      if (response.ok && req.params.action === "login") {
        await security.login(
          req,
          data.credential,
          data.tenant || "",
          req.body.remember === true,
        );
        delete data.credential;
      }
      console.info(JSON.stringify({event:'account_request',requestId,action:req.params.action,status:response.status,durationMs:Date.now()-started}));
      return res.status(response.status).json(clean(data, response.status));
    } catch (error) {
      const timeout = error instanceof Error && ['TimeoutError','AbortError'].includes(error.name);
      const status = timeout ? 504 : stage === 'response' ? 502 : stage === 'session' ? 500 : 503;
      const code = timeout ? 'ACCOUNT_SERVICE_TIMEOUT' : status === 502 ? 'ACCOUNT_SERVICE_INVALID_RESPONSE' : status === 500 ? 'ACCOUNT_INTERNAL_ERROR' : 'ACCOUNT_SERVICE_UNAVAILABLE';
      console.error(JSON.stringify({event:'account_request_failed',requestId,supportId:'ERRO-'+requestId,action:req.params.action,stage,status,code,durationMs:Date.now()-started}),error);
      return res.status(status).json({code,message:timeout
        ? 'A confirmação está demorando mais que o esperado. Confira seu e-mail antes de tentar novamente; o cadastro pode ter sido concluído.'
        : status === 503 ? 'Não foi possível conectar ao serviço de contas. Tente novamente em alguns instantes.'
        : 'Não foi possível concluir a solicitação agora. Tente novamente em alguns instantes.'});
    }
  });
  app.get("/api/saas/plans", async (_req, res) => {
    try {
      const r = await fetch(`${backend}/public/saas/plans`, {
        headers: {'X-Request-Id': String(res.getHeader('X-Request-Id') || '')},
        signal: AbortSignal.timeout(8000),
      });
      res.status(r.status).json(await r.json());
    } catch (error) {
      console.error('plans_request_failed', {supportId:res.getHeader('X-Support-Id')}, error);
      res.status(503).json({ message: "Planos indisponíveis no momento." });
    }
  });
  app.use(["/api/saas", "/api/platform"], async (req, res, next) => {
    // Explicit allowlist prevents turning this into an arbitrary backend proxy.
    const root = req.baseUrl === "/api/platform" ? "/platform" : "/saas";
    const route = root + req.path;
    const allowed =
      /^\/saas\/(account|select|logout|workspace(?:\/(?:branding|database))?|sessions(?:\/revoke-others|\/[a-f0-9-]{36})?)$/.test(
        route,
      ) || /^\/platform\/(?:databases|tenants(?:\/[a-f0-9-]{36})?)$/.test(route);
    if (!allowed) return next();
    const credential = req.headers.authorization;
    if (!credential?.startsWith("Bearer "))
      return res
        .status(401)
        .json({ message: "Entre novamente para acessar esta área." });
    try {
      const response = await fetch(
        `${backend}${route}${req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : ""}`,
        {
          method: req.method,
          headers: {
            Authorization: credential,
            "X-Request-Id": String(res.getHeader('X-Request-Id') || ''),
            "Content-Type": "application/json",
          },
          body: ["GET", "HEAD"].includes(req.method)
            ? undefined
            : JSON.stringify(req.body || {}),
          signal: AbortSignal.timeout(15000),
        },
      );
      const data = await response.json();
      if (response.ok && route === "/saas/select") {
        await security.login(
          req,
          data.credential,
          data.tenant || "",
          req.session.remembered === true,
        );
        delete data.credential;
      }
      return res.status(response.status).json(clean(data, response.status));
    } catch (error) {
      console.error('account_request_failed', {supportId:res.getHeader('X-Support-Id')}, error);
      return res
        .status(503)
        .json({ message: "Não foi possível concluir agora. Tente novamente." });
    }
  });
}
function clean(data: any, status: number) {
  if (status < 400) return data;
  if (data?.success === false && typeof data?.code === 'string') return data;
  if (status === 401)
    return { message: "E-mail ou senha inválidos, ou sessão expirada." };
  if (status === 503) {
    if (data?.code === "ACCOUNT_EMAIL_NOT_CONFIGURED")
      return {
        code: "ACCOUNT_EMAIL_NOT_CONFIGURED",
        message:
          "O envio de e-mails da plataforma ainda não está configurado. Entre em contato com o responsável pelo WHACRI para concluir a configuração.",
      };
    if (data?.code === "ACCOUNT_EMAIL_DELIVERY_FAILED")
      return {
        code: "ACCOUNT_EMAIL_DELIVERY_FAILED",
        message:
          "Não foi possível enviar o e-mail agora. Tente novamente em alguns instantes. Se o problema continuar, entre em contato com o suporte.",
      };
  }
  if (status >= 500)
    return {
      message:
        status === 503
          ? "Serviço indisponível. Confira a configuração com o responsável pela instalação."
          : "Não foi possível concluir agora. Tente novamente.",
    };
  return {
    message:
      typeof data.message === "string"
        ? data.message
        : "Confira os dados e tente novamente.",
  };
}
