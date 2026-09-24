import assert from 'node:assert/strict';

// Run against the isolated shadow server, never the production port.
const base='http://127.0.0.1:18080';
const password='Database-validation-123';
let checks=0;
async function request(path,method='GET',body,token,tenant,expected=200) {
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:token}:{}),...(tenant?{'X-WHACRI-Tenant':tenant}:{}),
    'X-WHACRI-Provisioning-Key':'database-validation-only-provisioning-key-123456'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();assert.equal(response.status,expected,`${method} ${path}: ${JSON.stringify(data)}`);checks++;return data;
}
const slugs=['validation-a-'+Date.now(),'validation-b-'+Date.now()];
const tokens=[],technicians=[];
for(const slug of slugs) {
  await request('/public/saas/empresas','POST',{empresaNome:slug,slug,administradorNome:'Admin',administradorEmail:'admin-validation@example.com',senha:password},null,null,201);
  const login=await request('/public/saas/accounts/login','POST',{email:'admin-validation@example.com',password,tenant:slug});
  tokens.push(login.credential);
  for(let i=0;i<2;i++) technicians.push(await request('/usuarios','POST',{nome:'Técnico '+i,email:`tech${i}@example.com`,senha:password,role:'TECNICO',ativo:true},login.credential,slug));
}
const a=await request('/chamados','POST',{titulo:'Only A',status:'ABERTO'},tokens[0],slugs[0]);
const b=await request('/chamados','POST',{titulo:'Only B',status:'ABERTO'},tokens[1],slugs[1]);
assert.equal(a.id,b.id);checks++; // identical IDs must remain isolated by database
const listA=await request('/chamados','GET',undefined,tokens[0],slugs[0]);assert.deepEqual(listA.map(t=>t.titulo),['Only A']);checks++;
await request('/chamados','GET',undefined,tokens[0],slugs[1],401);
const techTokens=[];
for(let i=0;i<2;i++) techTokens.push((await request('/public/saas/accounts/login','POST',{email:`tech${i}@example.com`,password,tenant:slugs[0]})).credential);
const outcomes=await Promise.all(techTokens.map(token=>fetch(base+`/chamados/${a.id}/claim`,{method:'POST',headers:{Authorization:token,'X-WHACRI-Tenant':slugs[0]}})));
assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409]);checks++;
const claimed=await request(`/chamados/${a.id}`,'GET',undefined,tokens[0],slugs[0]);assert.ok(claimed.tecnicoResponsavel);checks++;
const untouched=await request(`/chamados/${b.id}`,'GET',undefined,tokens[1],slugs[1]);assert.equal(untouched.tecnicoResponsavel,null);checks++;
const statuses=[];
for(let i=0;i<2;i++) statuses.push(await request('/saas/workspace/database','GET',undefined,tokens[i],slugs[i]));
assert.notEqual(statuses[0].database,statuses[1].database);assert.ok(statuses.every(s=>s.isolated));checks+=2;
await request('/saas/workspace/database','GET',undefined,techTokens[0],slugs[0],403);
const platform=(await request('/public/saas/accounts/login','POST',{email:'platform-validation@example.com',password})).credential;
const catalog=await request('/platform/databases','GET',undefined,platform);
assert.ok(catalog.some(d=>d.company===slugs[0]));checks++;
await request('/platform/databases','GET',undefined,tokens[0],slugs[0],403);
await request('/saas/account','GET',undefined,tokens[0]); // token discovery without tenant header
console.log(JSON.stringify({checks,passed:true,slugs,databases:statuses.map(s=>s.database)},null,2));
