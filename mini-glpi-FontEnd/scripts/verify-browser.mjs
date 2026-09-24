import {chromium} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs/promises';
const base = process.env.E2E_URL || 'http://127.0.0.1:13000';
if (!new URL(base).hostname.match(/^(127\.0\.0\.1|localhost)$/)) throw new Error('Use somente uma instância local de teste.');
await fs.mkdir('test-results', {recursive:true});
const browser = await chromium.launch({channel:'msedge', headless:true});
const browserContext = await browser.newContext({viewport:{width:1440,height:1000}});
const page = await browserContext.newPage();
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const report={checks:[], accessibility:[], errors};
try {
  await page.goto(base+'/dev/empresas');
  await page.locator('[name=chave]').fill('e2e-provision-key-with-at-least-32-chars');
  await page.locator('[name=empresaNome]').fill('Empresa Validação');
  const slug='validacao-'+Date.now();
  await page.locator('[name=slug]').fill(slug);
  await page.locator('[name=administradorNome]').fill('Administrador de teste');
  await page.locator('[name=administradorEmail]').fill('admin@example.com');
  await page.locator('[name=senha]').fill('Validation-password-123');
  await page.locator('[name=confirmacao]').fill('Validation-password-123');
  await page.getByRole('button',{name:'Criar empresa e administrador'}).click();
  await page.getByRole('heading',{name:'Empresa cadastrada'}).waitFor({timeout:20000});
  report.checks.push('Empresa e administrador cadastrados pelo painel');
  await page.goto(base+'/'+slug);
  await page.getByRole('button',{name:'Entrar na plataforma'}).waitFor();
  for (const width of [320,375,768,1024,1440]) {
    await page.setViewportSize({width,height:1000});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
    if(overflow) throw new Error('Overflow no login em '+width);
    await page.screenshot({path:`test-results/login-${width}.png`,fullPage:true});
    report.checks.push('Login sem overflow em '+width+'px');
  }
  report.accessibility.push({screen:'login',violations:(await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.length}))});
  await page.getByLabel('E-mail',{exact:true}).fill('admin@example.com');
  await page.getByLabel('Senha',{exact:true}).fill('Validation-password-123');
  await page.getByRole('button',{name:'Entrar na plataforma'}).click();
  await page.getByRole('heading',{name:'Bem-vindo de volta'}).waitFor({state:'hidden',timeout:20000});
  await page.waitForTimeout(2500);
  await page.screenshot({path:'test-results/dashboard-1440.png',fullPage:true});
  if(await page.evaluate(()=>localStorage.getItem('glpi_auth_token'))) throw new Error('Credencial persistida no navegador');
  const cookies=await page.context().cookies();
  if(!cookies.some(c=>c.name==='whacri.sid' && c.httpOnly && c.sameSite==='Strict')) throw new Error('Cookie de sessão inválido');
  report.checks.push('Login com cookie HttpOnly, sem credenciais no localStorage');
  await page.reload();
  await page.waitForTimeout(1500);
  if(await page.getByRole('button',{name:'Entrar na plataforma'}).isVisible()) throw new Error('Sessão não restaurada');
  report.checks.push('Sessão restaurada após recarregar');
  report.accessibility.push({screen:'dashboard',violations:(await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({html:n.html,summary:n.failureSummary}))}))});
  for (const width of [320,375,768,1024,1440]) {
    await page.setViewportSize({width,height:1000});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
    report.checks.push(`Dashboard ${width}px: ${overflow?'COM OVERFLOW':'sem overflow'}`);
    await page.screenshot({path:`test-results/dashboard-${width}.png`,fullPage:true});
  }
  const operation=await page.evaluate(async tenant=>{
    const h={'Content-Type':'application/json','X-WHACRI-Tenant':tenant};
    const created=await fetch('/api/chamados',{method:'POST',headers:h,body:JSON.stringify({titulo:'Chamado de validação',descricao:'Teste isolado',prioridade:'MEDIA'})});
    const ticket=await created.json();
    if(!created.ok) return {created:created.status,error:ticket};
    const commented=await fetch(`/api/chamados/${ticket.id}/comentarios`,{method:'POST',headers:h,body:JSON.stringify({mensagem:'Comentário de validação'})});
    return {created:created.status,commented:commented.status};
  },slug);
  report.operation=operation;
  if(operation.created!==200 || operation.commented!==200) throw new Error('Falha no fluxo de chamado: '+JSON.stringify(operation));
  report.checks.push('Chamado e comentário salvos pela API autenticada do navegador');
  const csrf=await page.evaluate(async()=> (await (await fetch('/api/auth/csrf')).json()).csrfToken);
  const logout=await page.evaluate(async token=>(await fetch('/api/auth/logout',{method:'POST',headers:{'X-CSRF-Token':token}})).status,csrf);
  if(logout!==204) throw new Error('Logout falhou: '+logout);
  await page.reload();
  await page.getByRole('button',{name:'Entrar na plataforma'}).waitFor();
  report.checks.push('Logout revogado no servidor');
} catch(error) {
  report.failure=error.message;
  await page.screenshot({path:'test-results/failure.png',fullPage:true});
  process.exitCode=1;
} finally {
  await fs.writeFile('test-results/browser-report.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
  await browser.close();
}
