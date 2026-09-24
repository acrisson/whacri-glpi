import {chromium} from '@playwright/test';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const bundle=await build({stdin:{contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {installSecureFetch} from './src/utils/secureFetch';
import {ApiFeedback} from './src/components/ApiFeedback';
import {ErrorBoundary} from './src/components/ui';
installSecureFetch();
createRoot(document.getElementById('feedback')).render(React.createElement(ApiFeedback));
window.expired=0;window.addEventListener('whacri-session-expired',()=>window.expired++);
document.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();try{await fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});}catch{}});
window.checkError=async path=>{try{await fetch(path);}catch(e){window.lastError=e.message;}};
window.crash=()=>{function Broken(){throw new Error('NullPointerException secret');}createRoot(document.getElementById('crash')).render(React.createElement(ErrorBoundary,null,React.createElement(Broken)));};
`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage();let saves=0,release;let reference;
const id='00000000-0000-4000-8000-000000000001';
await page.route('http://errors.test/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<div id="feedback"></div><form><label>E-mail<input name="email"></label><button type="submit">Salvar</button></form><div id="crash"></div><script src="/test.js"></script>'});
  if(path==='/test.js')return route.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text});
  if(path==='/api/auth/csrf')return route.fulfill({json:{csrfToken:'test'}});
  if(path==='/api/save'){
    saves++;await new Promise(resolve=>release=resolve);
    return route.fulfill({status:400,headers:{'X-Request-Id':id},json:{success:false,status:400,code:'VALIDATION_ERROR',message:'Confira os campos destacados.',details:[{field:'email',message:'Informe um endereço de e-mail válido.'}]}});
  }
  if(path==='/api/client-errors'){reference=route.request().postDataJSON().reference;return route.fulfill({status:202,json:{success:true}});}
  if(path==='/api/offline')return route.abort('connectionrefused');
  if(path==='/api/expired')return route.fulfill({status:401,headers:{'X-Request-Id':id},json:{message:'Unauthorized'}});
  return route.fulfill({status:500,headers:{'X-Request-Id':id},contentType:'text/html',body:'<html>SQLException password=secret</html>'});
});
try{
  await page.goto('http://errors.test/');await page.locator('button[type=submit]').click();
  await page.waitForFunction(()=>document.querySelector('form').dataset.apiBusy==='true');
  assert.equal(await page.locator('button[type=submit]').isDisabled(),true);
  await page.locator('form').evaluate(form=>form.requestSubmit());
  assert.equal(saves,1);release();
  await page.locator('[data-api-field-error]').waitFor();
  assert.equal(await page.locator('input').getAttribute('aria-invalid'),'true');
  assert.equal(await page.locator('input').evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.locator('button[type=submit]').isEnabled(),true);
  assert.ok((await page.locator('body').innerText()).includes('Informe um endereço de e-mail válido.'));
  await page.evaluate(()=>window.checkError('/api/explode'));
  assert.ok(!(await page.locator('body').innerText()).includes('secret'));
  assert.ok((await page.locator('body').innerText()).includes('ERRO-'+id));
  await page.evaluate(()=>window.checkError('/api/offline'));
  assert.match(await page.evaluate(()=>window.lastError),/Verifique sua internet/);
  await page.evaluate(()=>window.checkError('/api/expired'));
  await page.getByRole('link',{name:'Entrar novamente'}).waitFor();assert.equal(await page.evaluate(()=>window.expired),1);
  await page.evaluate(()=>window.crash());
  await page.waitForFunction(()=>document.querySelector('#crash').textContent.includes('ERRO-'));
  await page.waitForFunction(()=>!document.querySelector('#crash').textContent.includes('secret'));
  assert.ok(reference);assert.ok((await page.locator('#crash').innerText()).includes('ERRO-'+reference));
  console.log('Browser checks passed: field placement, focus, pending state, duplicate submission, recovery, safe HTML errors, network, expired session and error-boundary support reference.');
}finally{await browser.close();}
