import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {installSecurity, context} from '../security';
import {currentWorkspaceSlug} from '../src/utils/workspace';
import type {Server} from 'node:http';

let server: Server;
let base: string;
before(async () => {
  process.env.LOCAL_HTTPS_ENABLED = 'false';
  const app = express();
  const security = installSecurity(app, false);
  app.use(express.json());
  app.post('/api/auth/login', async (req, res) => {
    await security.login(req, 'Basic test-backend-credential', 'empresa-a');
    res.json({user: {id: 1}, token: 'session'});
  });
  app.get('/api/private', (req, res) => {
    if (!req.headers.authorization) return res.status(401).json({error:'Entre novamente'});
    res.json({tenant: context().tenant});
  });
  app.post('/api/write', (_req, res) => res.json({ok:true}));
  // Test fixture only: simulate an old session or an encryption-key rotation.
  app.post('/test/stale-session', (req, res) => {
    req.session.credential = 'unreadable-old-credential';
    req.session.tenant = 'empresa-antiga';
    req.session.issuedAt = req.body.expired ? 1 : Date.now();
    res.json({ok:true});
  });
  app.post('/api/saas/accounts/signup', (req, res) => res.json({ok:true, authenticated:!!req.headers.authorization}));
  server = await new Promise<Server>(resolve => { const listener=app.listen(0,'127.0.0.1',()=>resolve(listener)); });
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
after(() => new Promise<void>(resolve => { server.close(()=>resolve()); server.closeAllConnections(); }));
async function csrf(cookie = '') {
  const res=await fetch(base+'/api/auth/csrf',{headers:{cookie}});
  return {cookie:res.headers.get('set-cookie')!.split(';')[0], token:(await res.json()).csrfToken, header:res.headers.get('set-cookie')!};
}
async function login() {
  const first=await csrf();
  const res=await fetch(base+'/api/auth/login',{method:'POST',headers:{cookie:first.cookie,'X-CSRF-Token':first.token}});
  assert.equal(res.status,200);
  return {cookie:res.headers.get('set-cookie')!.split(';')[0], first, body:await res.json()};
}
test('session cookie is HttpOnly, SameSite Strict and expires',async()=>{
  const data=await csrf(); assert.match(data.header,/HttpOnly/); assert.match(data.header,/SameSite=Strict/); assert.match(data.header,/Expires=/);
});
test('mutation without CSRF is denied',async()=>{assert.equal((await fetch(base+'/api/write',{method:'POST'})).status,403);});

for (const expired of [true, false]) test(`public signup accepts valid CSRF despite stale credentials (expired=${expired})`,async()=>{
  const data=await csrf();
  await fetch(base+'/test/stale-session',{method:'POST',headers:{cookie:data.cookie,'X-CSRF-Token':data.token,'Content-Type':'application/json'},body:JSON.stringify({expired})});
  const token=await csrf(data.cookie);
  const res=await fetch(base+'/api/saas/accounts/signup',{method:'POST',headers:{cookie:data.cookie,'X-CSRF-Token':token.token}});
  assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true,authenticated:false});
  assert.equal((await fetch(base+'/api/private',{headers:{cookie:data.cookie}})).status,401);
  assert.equal((await fetch(base+'/api/saas/accounts/signup',{method:'POST',headers:{cookie:data.cookie}})).status,403);
});
test('mutation with valid session-bound CSRF succeeds',async()=>{
  const data=await csrf(); assert.equal((await fetch(base+'/api/write',{method:'POST',headers:{cookie:data.cookie,'X-CSRF-Token':data.token}})).status,200);
});
test('CSRF cannot be reused in another session',async()=>{
  const a=await csrf(), b=await csrf(); assert.equal((await fetch(base+'/api/write',{method:'POST',headers:{cookie:b.cookie,'X-CSRF-Token':a.token}})).status,403);
});
test('browser-supplied Basic header cannot bypass the session',async()=>{
  assert.equal((await fetch(base+'/api/private',{headers:{Authorization:'Basic forged'}})).status,401);
});
test('login rotates session identifier and does not return backend credentials',async()=>{
  const data=await login(); assert.notEqual(data.cookie,data.first.cookie); assert.equal(data.body.token,'session'); assert.ok(!JSON.stringify(data.body).includes('test-backend-credential'));
});
test('authenticated session cannot spoof another tenant',async()=>{
  const data=await login(); assert.equal((await fetch(base+'/api/private',{headers:{cookie:data.cookie,'X-WHACRI-Tenant':'empresa-b'}})).status,403);
});
test('session resolves its tenant when header is absent',async()=>{
  const data=await login(); const res=await fetch(base+'/api/private',{headers:{cookie:data.cookie}}); assert.deepEqual(await res.json(),{tenant:'empresa-a'});
});
test('current tenant slug keeps the stored company on root-hosted app routes',()=>{
  const previousWindow = (globalThis as any).window;
  const previousLocalStorage = (globalThis as any).localStorage;
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, String(value)); },
      removeItem: (key: string) => { storage.delete(key); }
    },
    configurable: true
  });
  Object.defineProperty(globalThis, 'window', {
    value: { location: { pathname: '/', hostname: 'app.whacri.com' } },
    configurable: true
  });
  storage.set('glpi_tenant_slug', 'acrisson');
  assert.equal(currentWorkspaceSlug(), 'acrisson');
  if (previousWindow) {
    Object.defineProperty(globalThis, 'window', { value: previousWindow, configurable: true });
  } else {
    delete (globalThis as any).window;
  }
  if (previousLocalStorage) {
    Object.defineProperty(globalThis, 'localStorage', { value: previousLocalStorage, configurable: true });
  } else {
    delete (globalThis as any).localStorage;
  }
});
test('logout revokes server session',async()=>{
  const data=await login(); const token=await csrf(data.cookie);
  assert.equal((await fetch(base+'/api/auth/logout',{method:'POST',headers:{cookie:data.cookie,'X-CSRF-Token':token.token}})).status,204);
  assert.equal((await fetch(base+'/api/private',{headers:{cookie:data.cookie}})).status,401);
});
test('responses do not expose server technology and cannot be cached',async()=>{
  const res=await fetch(base+'/api/private'); assert.equal(res.headers.get('x-powered-by'),null); assert.equal(res.headers.get('cache-control'),'no-store'); assert.equal(res.headers.get('x-content-type-options'),'nosniff'); assert.ok(res.headers.get('x-request-id'));
});
