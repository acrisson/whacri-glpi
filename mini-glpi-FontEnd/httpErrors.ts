import {randomUUID} from 'node:crypto';
import type {Express,ErrorRequestHandler,RequestHandler} from 'express';
import {normalizeProblem} from './src/utils/apiErrors';

export const errorContract: RequestHandler = (req,res,next) => {
  const id=randomUUID();res.setHeader('X-Request-Id',id);res.setHeader('X-Support-Id','ERRO-'+id);
  const json=res.json.bind(res),send=res.send.bind(res);
  let sending=false;
  res.json = ((body:any)=>{
    if(res.statusCode>=400) {
      const upstreamRequestId=typeof body?.requestId==='string'?body.requestId:undefined;
      body=normalizeProblem(res.statusCode,body,id);
      console.warn(JSON.stringify({event:'request_rejected',requestId:id,upstreamRequestId,supportId:body.supportId,code:body.code,status:res.statusCode,method:req.method}));
    }
    sending=true;try{return json(body);}finally{sending=false;}
  }) as typeof res.json;
  res.send = ((body:any)=>res.statusCode>=400&&!sending?res.json(body):send(body)) as typeof res.send;
  next();
};

/** Express 4 does not forward rejected async handlers automatically. Preserve its error-handler arity. */
export function installAsyncErrors(app:Express) {
  const wrap=(handler:any):any=>Array.isArray(handler)?handler.map(wrap):typeof handler!=='function'||handler.length===4?handler:
    function(req:any,res:any,next:any){try{const result=handler(req,res,next);if(result&&typeof result.catch==='function')result.catch(next);}catch(error){next(error);}};
  for(const method of ['get','post','put','patch','delete','options','all','use'] as const){
    const original=(app[method] as any).bind(app);
    (app as any)[method]=(...args:any[])=>original(...args.map(wrap));
  }
}
export const httpErrorHandler: ErrorRequestHandler = (error,req,res,next) => {
  if(res.headersSent)return next(error);
  const status=error?.type==='entity.too.large'?413:error?.type==='entity.parse.failed'?400:
    ['encoding.unsupported','charset.unsupported'].includes(error?.type)?415:500;
  const id=String(res.getHeader('X-Request-Id')||randomUUID());
  console.error('request_failed',{requestId:id,supportId:'ERRO-'+id,method:req.method},error);
  res.status(status).json(normalizeProblem(status,null,id));
};
