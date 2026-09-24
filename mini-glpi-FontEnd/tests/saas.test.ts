import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { installSecurity } from "../security";
import { installSaas } from "../saas";
let api: Server,
  proxy: Server,
  base: string,
  receivedAuthorization = "";
const SECRET = "Bearer test-only-opaque-server-session";
const start = (app: express.Express) =>
  new Promise<Server>((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
before(async () => {
  process.env.LOCAL_HTTPS_ENABLED = "false";
  const backend = express();
  backend.use(express.json());
  backend.post("/public/saas/accounts/login", (_req, res) =>
    res.json({ credential: SECRET, tenant: "empresa-a", workspaces: [] }),
  );
  backend.post("/public/saas/accounts/signup", async (req, res) => {
    if (req.body.failure === 'hang') return;
    if (req.body.failure === 'slow-success') {
      await new Promise(resolve => setTimeout(resolve,16000));
      return res.status(201).json({message:'Cadastro realizado.'});
    }
    if (req.body.failure === "non-json")
      return res.status(503).type("text/html").send(`<p>${SECRET}</p>`);
    return res.status(503).json({
      code: req.body.failure,
      message: `Internal provider error: ${SECRET}`,
    });
  });
  backend.get("/saas/account", (req, res) => {
    receivedAuthorization = String(req.headers.authorization);
    res.json({ tenant: "empresa-a" });
  });
  backend.post("/saas/select", (_req, res) =>
    res.json({
      credential: SECRET + "-rotated",
      tenant: "empresa-b",
      workspaces: [],
    }),
  );
  backend.post("/saas/logout", (_req, res) => res.json({ success: true }));
  api = await start(backend);
  const app = express(),
    security = installSecurity(app, false);
  app.use(express.json());
  installSaas(app, `http://127.0.0.1:${(api.address() as any).port}`, security);
  proxy = await start(app);
  base = `http://127.0.0.1:${(proxy.address() as any).port}`;
});
after(async () => {
  for (const server of [proxy, api]) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
async function csrf(cookie = "") {
  const r = await fetch(base + "/api/auth/csrf", { headers: { cookie } });
  return {
    cookie: r.headers.get("set-cookie")!.split(";")[0],
    token: (await r.json()).csrfToken,
  };
}
async function login() {
  const c = await csrf();
  const r = await fetch(base + "/api/saas/accounts/login", {
    method: "POST",
    headers: {
      cookie: c.cookie,
      "X-CSRF-Token": c.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: "test@example.com",
      password: "Test-password",
      remember: true,
    }),
  });
  return {
    response: r,
    body: await r.json(),
    cookie: r.headers.get("set-cookie")!.split(";")[0],
  };
}
test("BFF never returns opaque backend credentials", async () => {
  const r = await login();
  assert.equal(r.response.status, 200);
  assert.equal(r.body.credential, undefined);
  assert.equal(JSON.stringify(r.body).includes(SECRET), false);
});
test("BFF restores credentials only from its HttpOnly session", async () => {
  const l = await login();
  const r = await fetch(base + "/api/saas/account", {
    headers: { cookie: l.cookie, Authorization: "Bearer attacker" },
  });
  assert.equal(r.status, 200);
  assert.equal(receivedAuthorization, SECRET);
});
test("workspace selection rotates cookie and strips the new secret", async () => {
  const l = await login(),
    c = await csrf(l.cookie);
  const r = await fetch(base + "/api/saas/select", {
    method: "POST",
    headers: {
      cookie: c.cookie,
      "X-CSRF-Token": c.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ membershipId: "test-only" }),
  });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.tenant, "empresa-b");
  assert.equal(data.credential, undefined);
  assert.notEqual(r.headers.get("set-cookie")!.split(";")[0], l.cookie);
});
test("public SaaS mutations require CSRF and private pages require session", async () => {
  assert.equal(
    (await fetch(base + "/api/saas/accounts/signup", { method: "POST" }))
      .status,
    403,
  );
  assert.equal(
    (
      await fetch(base + "/api/saas/account", {
        headers: { Authorization: SECRET },
      })
    ).status,
    401,
  );
});

async function signupFailure(failure: string) {
  const c = await csrf();
  return fetch(base + "/api/saas/accounts/signup", {
    method: "POST",
    headers: {
      cookie: c.cookie,
      "X-CSRF-Token": c.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ failure }),
  });
}

test("missing account mail configuration returns a safe and specific explanation", async () => {
  const response = await signupFailure("ACCOUNT_EMAIL_NOT_CONFIGURED");
  assert.equal(response.status, 503);
  const data=await response.json();assert.equal(data.success,false);assert.equal(data.code,'ACCOUNT_EMAIL_NOT_CONFIGURED');
  assert.match(data.message,/envio de e-mails.*configurado/);assert.equal(data.supportId,'ERRO-'+response.headers.get('X-Request-Id'));
});

test("account email delivery failure returns a safe retry explanation", async () => {
  const response = await signupFailure("ACCOUNT_EMAIL_DELIVERY_FAILED");
  assert.equal(response.status, 503);
  const data=await response.json();assert.equal(data.code,'ACCOUNT_EMAIL_DELIVERY_FAILED');assert.match(data.message,/Não foi possível enviar o e-mail/);assert.equal(data.status,503);
});

test("unknown service errors do not disclose backend messages or codes", async () => {
  const response = await signupFailure(`UNEXPECTED_${SECRET}`);
  assert.equal(response.status, 503);
  const data=await response.json();assert.equal(data.code,'SERVICE_UNAVAILABLE');assert.ok(!JSON.stringify(data).includes(SECRET));assert.match(data.message,/temporariamente indisponível/);
});

test("non-JSON account backend response is a bad gateway, not a connection failure", async () => {
  const response = await signupFailure("non-json");
  assert.equal(response.status, 502);
  const data=await response.json();assert.equal(data.code,'ACCOUNT_SERVICE_INVALID_RESPONSE');assert.equal(data.success,false);assert.match(data.message,/Tente novamente/);assert.ok(!JSON.stringify(data).includes('<html'));
});

test('signup waits for a successful transaction taking longer than the old 15-second timeout',async()=>{
  const response=await signupFailure('slow-success');
  assert.equal(response.status,201);
});

test('unreachable account backend returns 503 without internal connection details',async()=>{
  const dead=await start(express());const port=(dead.address() as any).port;
  await new Promise<void>(resolve=>dead.close(()=>resolve()));
  const app=express();const security=installSecurity(app,false);app.use(express.json());
  installSaas(app,`http://127.0.0.1:${port}`,security);
  const gateway=await start(app);const url=`http://127.0.0.1:${(gateway.address() as any).port}`;
  try {
    const first=await fetch(url+'/api/auth/csrf');const cookie=first.headers.get('set-cookie')!.split(';')[0];const {csrfToken}=await first.json();
    const response=await fetch(url+'/api/saas/accounts/signup',{method:'POST',headers:{cookie,'X-CSRF-Token':csrfToken,'Content-Type':'application/json'},body:'{}'});
    assert.equal(response.status,503);const data=await response.json();assert.equal(data.code,'ACCOUNT_SERVICE_UNAVAILABLE');assert.ok(!JSON.stringify(data).includes('ECONNREFUSED'));
  } finally {gateway.closeAllConnections();await new Promise<void>(resolve=>gateway.close(()=>resolve()));}
});

test('a real deadline returns 504 and warns that signup may have completed',async()=>{
  const app=express();const security=installSecurity(app,false);app.use(express.json());
  const previous=process.env.ACCOUNT_REQUEST_TIMEOUT_MS;
  try {process.env.ACCOUNT_REQUEST_TIMEOUT_MS='1000';installSaas(app,`http://127.0.0.1:${(api.address() as any).port}`,security);}
  finally {if(previous===undefined)delete process.env.ACCOUNT_REQUEST_TIMEOUT_MS;else process.env.ACCOUNT_REQUEST_TIMEOUT_MS=previous;}
  const gateway=await start(app);const url=`http://127.0.0.1:${(gateway.address() as any).port}`;
  try {
    const first=await fetch(url+'/api/auth/csrf');const cookie=first.headers.get('set-cookie')!.split(';')[0];const {csrfToken}=await first.json();
    const response=await fetch(url+'/api/saas/accounts/signup',{method:'POST',headers:{cookie,'X-CSRF-Token':csrfToken,'Content-Type':'application/json'},body:JSON.stringify({failure:'hang'})});
    assert.equal(response.status,504);const data=await response.json();assert.equal(data.code,'ACCOUNT_SERVICE_TIMEOUT');assert.match(data.message,/cadastro pode ter sido concluído/);
  } finally {gateway.closeAllConnections();await new Promise<void>(resolve=>gateway.close(()=>resolve()));}
});
