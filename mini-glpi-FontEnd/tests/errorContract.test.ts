import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {once} from 'node:events';
import {errorContract,httpErrorHandler,installAsyncErrors} from '../httpErrors';
import {normalizeProblem,userMessage,ApiFailure,apiRequest,UserFacingError} from '../src/utils/apiErrors';
import {renderToStaticMarkup} from 'react-dom/server';
import React from 'react';
import {ErrorNotice} from '../src/components/ApiFeedback';
import {isSessionTenantMismatch} from '../security';

test('normalization discards technical payloads and unknown codes',()=>{
  for(const status of [400,401,403,404,409,429,500,502,503,504]){
    const p=normalizeProblem(status,{code:'SQLException_secret',message:'password=secret',error:'NullPointerException',trace:'at server:12'});
    assert.equal(p.success,false);assert.equal(p.status,status);assert.ok(!JSON.stringify(p).includes('secret'));assert.ok(!JSON.stringify(p).includes('Exception'));
  }
  assert.ok(!userMessage(new TypeError('Cannot read properties of secret')).includes('secret'));
});
test('validation survives normalization and visual output never renders the internal code',()=>{
  const p=normalizeProblem(400,{success:false,code:'VALIDATION_ERROR',message:'Confira os campos destacados.',details:[{field:'email',message:'Informe um endereço de e-mail válido.'}]},'00000000-0000-4000-8000-000000000001');
  assert.equal(p.fields.email,'Informe um endereço de e-mail válido.');assert.equal(userMessage(new ApiFailure(p)),p.message);
  const html=renderToStaticMarkup(React.createElement(ErrorNotice,{problem:p}));
  assert.ok(html.includes(p.supportId));assert.ok(html.includes('endereço de e-mail válido'));assert.ok(!html.includes('VALIDATION_ERROR'));assert.ok(html.includes('role="alert"'));
});
test('authored local validation stays useful while unknown exceptions remain private',()=>{
  assert.equal(userMessage(new UserFacingError('Informe um limite maior que zero.')),'Informe um limite maior que zero.');
  assert.ok(!userMessage(new Error('NullPointerException password=hidden')).includes('hidden'));
  assert.ok(!userMessage(new UserFacingError('SQLException password=hidden')).includes('hidden'));
});
test('empty successful responses are accepted without a JSON parsing error',async()=>{
  const app=express();app.delete('/empty',(_req,res)=>res.status(204).end());
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  try {
    assert.equal(await apiRequest(`http://127.0.0.1:${(server.address() as any).port}/empty`,{method:'DELETE'}),undefined);
  } finally {server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
test('async exceptions, legacy text errors and JSON errors share the contract',async()=>{
  const app=express();installAsyncErrors(app);app.use(errorContract);
  app.get('/explode',async()=>{throw new Error('SQLException password=secret');});
  app.get('/legacy',(_req,res)=>res.status(403).send('<html>secret</html>'));
  app.get('/json',(_req,res)=>res.status(409).json({error:'duplicate key secret'}));
  app.use(httpErrorHandler);
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    for(const [path,status] of [['explode',500],['legacy',403],['json',409]] as const){
      const res=await fetch(`http://127.0.0.1:${(server.address() as any).port}/${path}`);const p=await res.json();
      assert.equal(res.status,status);assert.equal(p.status,status);assert.equal(p.success,false);assert.equal(p.supportId,'ERRO-'+res.headers.get('X-Request-Id'));assert.ok(!JSON.stringify(p).includes('secret'));assert.ok(Array.isArray(p.details));
    }
  }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('tenant mismatch is explicitly flagged for the tenant-bound access rule', () => {
  assert.equal(isSessionTenantMismatch('empresa-a', 'empresa-b'), true);
  assert.equal(isSessionTenantMismatch('empresa-a', 'empresa-a'), false);
  assert.equal(isSessionTenantMismatch('', 'empresa-a'), false);
});
