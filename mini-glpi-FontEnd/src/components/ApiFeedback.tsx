import {useEffect,useState} from 'react';
import type {ApiProblem} from '../utils/apiErrors';
export function ErrorNotice({problem,onClose}:{problem:ApiProblem;onClose?:()=>void}){
  const warning=problem.status>=400&&problem.status<500;
  return <section role="alert" className={`rounded-xl border ${warning?'border-amber-400 bg-amber-50':'border-rose-300 bg-white'} p-4 text-slate-900 shadow-lg`}>
    <p className="font-semibold">{warning?'Confira as informações':'Não foi possível concluir'}</p><p className="mt-2 text-sm">{problem.message}</p>
    {problem.details.length>0&&<ul className="mt-2 list-disc pl-5 text-sm">{[...new Set(problem.details.map(d=>d.message))].map(m=><li key={m}>{m}</li>)}</ul>}
    {problem.supportId&&<p className="mt-2 break-all text-xs">Se o problema continuar, informe ao suporte: <strong>{problem.supportId}</strong></p>}
    {problem.status===401&&<a href="/login" className="mt-2 inline-block underline">Entrar novamente</a>}
    {onClose&&<button type="button" onClick={onClose} className="mt-3 block text-sm underline">Fechar aviso</button>}
  </section>;
}
export function ApiFeedback(){
  const [problem,setProblem]=useState<ApiProblem|null>(null),[pending,setPending]=useState(0),[success,setSuccess]=useState(false);
  useEffect(()=>{
    const error=(event:Event)=>{setProblem((event as CustomEvent<ApiProblem>).detail);setSuccess(false);};
    const state=(event:Event)=>setPending(count=>Math.max(0,count+(event as CustomEvent<number>).detail));
    const done=()=>{setProblem(null);setSuccess(true);};
    window.addEventListener('whacri-api-error',error);window.addEventListener('whacri-request-state',state);window.addEventListener('whacri-request-success',done);
    return ()=>{window.removeEventListener('whacri-api-error',error);window.removeEventListener('whacri-request-state',state);window.removeEventListener('whacri-request-success',done);};
  },[]);
  useEffect(()=>{if(success){const timer=setTimeout(()=>setSuccess(false),3000);return()=>clearTimeout(timer);}},[success]);
  return <aside className="fixed bottom-4 right-4 z-[10000] w-[min(26rem,calc(100vw-2rem))] space-y-2" aria-label="Estado das operações">
    {pending>0&&<p role="status" className="rounded-lg bg-sky-950 px-4 py-2 text-sm text-white">Processando… Aguarde um instante.</p>}
    {success&&!problem&&pending===0&&<p role="status" className="rounded-lg bg-emerald-900 px-4 py-2 text-sm text-white">Solicitação concluída.</p>}
    {problem&&<ErrorNotice problem={problem} onClose={()=>setProblem(null)}/>}
  </aside>;
}
