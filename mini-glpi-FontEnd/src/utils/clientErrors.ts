import {ApiFailure,normalizeProblem} from './apiErrors';
import {createReference} from './reference';
type Report={reference:string;name:string;stack:string};
let queue:Report[]=[];
let flushing=false;
// Kept in memory: no form values, credentials, URLs with query/fragment or persistent browser storage.
export function reportClientError(error:unknown):string {
  const reference=createReference();
  const name=error instanceof Error?error.name:'UnexpectedError';
  const stack=error instanceof Error?(error.stack||'').split('\n').slice(1).join('\n').replace(/https?:\/\/[^\s)]+/g,url=>url.split(/[?#]/)[0]).slice(0,8000):'';
  queue=[...queue.slice(-19),{reference,name,stack}];void flush();return 'ERRO-'+reference;
}
async function flush(){
  if(flushing||!navigator.onLine)return;
  flushing=true;
  try{while(queue.length){const r=await fetch('/api/client-errors',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(queue[0])});if(!r.ok)break;queue.shift();}}catch{/* retry when the network returns */}finally{flushing=false;}
}
export function installUnexpectedErrors(){
  const notify=(error:unknown)=>{
    if(error instanceof ApiFailure || (error instanceof Error&&error.name==='AbortError'))return;
    const supportId=reportClientError(error);const problem=normalizeProblem(500,null,supportId.slice(5));
    window.dispatchEvent(new CustomEvent('whacri-api-error',{detail:problem}));
  };
  window.addEventListener('unhandledrejection',event=>notify(event.reason));
  window.addEventListener('whacri-unexpected-error',event=>notify((event as CustomEvent).detail));
  window.addEventListener('error',event=>{if(event.error)notify(event.error);});
  window.addEventListener('online',()=>void flush());
}
