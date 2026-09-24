import {useEffect, useRef, useState} from 'react';
import {ArrowDown, ArrowUp, History} from 'lucide-react';
import type {Chamado, NivelSuporte} from '../types';
import {ticketApi} from './TicketAssignment';
import {userMessage} from '../utils/apiErrors';

const reasons=[
  'Necessidade de conhecimento especializado','Problema não solucionado no nível atual',
  'Problema de infraestrutura','Problema de sistema/desenvolvimento','Problema de banco de dados',
  'Necessidade de acesso administrativo','Incidente crítico','Outro'
];
const next:Record<NivelSuporte,NivelSuporte|null>={N1:'N2',N2:'N3',N3:null};
const previous:Record<NivelSuporte,NivelSuporte|null>={N1:null,N2:'N1',N3:'N2'};

export function LevelBadge({level}: {level?: NivelSuporte}) {
  const value=level || 'N1';
  const style=value==='N1'?'bg-sky-100 text-sky-800 border-sky-200':value==='N2'?'bg-violet-100 text-violet-800 border-violet-200':'bg-rose-100 text-rose-800 border-rose-200';
  return <span className={`inline-flex rounded-md border px-2 py-1 text-[11px] font-black tracking-wide ${style}`} aria-label={`Nível de suporte ${value}`}>{value}</span>;
}

export default function SupportLevelControl({ticket,role,onChanged,notify}:{ticket:Chamado;role:string;onChanged:()=>Promise<void>|void;notify?:(message:string,type?:'success'|'error'|'info')=>void}) {
  const level=ticket.nivelSuporte||'N1';
  const [mode,setMode]=useState<'escalate'|'return'|'history'|null>(null);
  const [reason,setReason]=useState(''),[other,setOther]=useState(''),[note,setNote]=useState('');
  const [items,setItems]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const staff=['ADMIN','TECNICO'].includes(role), active=!['RESOLVIDO','FECHADO'].includes(ticket.status);
  useEffect(()=>{if(mode) dialog.current?.showModal(); return()=>dialog.current?.close();},[mode]);
  useEffect(()=>{if(mode!=='history')return;setBusy(true);ticketApi(`${ticket.id}/service-history`).then(setItems).catch(e=>setError(userMessage(e))).finally(()=>setBusy(false));},[mode,ticket.id]);
  const open=(value:typeof mode)=>{setMode(value);setReason('');setOther('');setNote('');setError('');setItems([]);};
  const submit=async()=>{
    const motive=reason==='Outro'?other.trim():reason;
    if(!motive){setError('Informe o motivo da alteração de nível.');return;}
    setBusy(true);setError('');
    try{
      await ticketApi(`${ticket.id}/${mode==='escalate'?'escalate':'return-level'}`,'POST',{motivo:motive,observacao:note.trim()||undefined});
      const message=mode==='escalate'?`Chamado escalonado para ${next[level]}.`:`Chamado retornado para ${previous[level]}.`;
      setMode(null);notify?.(message,'success');await onChanged();
    }catch(e){const message=userMessage(e);setError(message);notify?.(message,'error');await onChanged();}finally{setBusy(false);}
  };
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xs text-slate-600">Nível atual</strong><LevelBadge level={level}/></div>
    <div className="flex flex-wrap gap-2 text-xs">
      {staff&&active&&next[level]&&<button type="button" className="ui-button" onClick={()=>open('escalate')}><ArrowUp size={14}/>Escalonar atendimento</button>}
      {staff&&active&&previous[level]&&<button type="button" className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700" onClick={()=>open('return')}><ArrowDown size={14} className="inline"/> Retornar nível</button>}
      <button type="button" className="text-sky-700 underline" onClick={()=>open('history')}><History size={13} className="inline"/> Histórico do atendimento</button>
    </div>
    {mode&&<dialog ref={dialog} className="ui-dialog w-full max-w-xl" onCancel={e=>{if(busy)e.preventDefault();else setMode(null)}}>
      <h2 className="text-lg font-bold">{mode==='history'?'Histórico do atendimento':mode==='escalate'?'Escalonar atendimento':'Retornar ao nível anterior'}</h2>
      <p className="my-2 text-sm text-slate-600">#{ticket.id} · <LevelBadge level={level}/> {mode==='escalate'&&next[level]?<> → <LevelBadge level={next[level]!}/></>:mode==='return'&&previous[level]?<> → <LevelBadge level={previous[level]!}/></>:null}</p>
      {mode!=='history'&&<div className="my-4 space-y-3">
        <label className="ui-label">Motivo *<select className="ui-input" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Selecione...</option>{reasons.map(x=><option key={x}>{x}</option>)}</select></label>
        {reason==='Outro'&&<label className="ui-label">Justificativa *<input className="ui-input" maxLength={500} value={other} onChange={e=>setOther(e.target.value)}/></label>}
        <label className="ui-label">Observação técnica<textarea className="ui-input" rows={4} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label>
      </div>}
      {mode==='history'&&<ol className="my-4 max-h-96 space-y-4 overflow-auto">{items.map(item=><li key={item.id} className="border-l-2 border-sky-200 pl-3 text-sm"><strong>{String(item.tipo).replaceAll('_',' ')}</strong><p>{item.nivelAnterior||'—'} → {item.nivelNovo||'—'} · por {item.autorNome}</p><p>{item.motivo}</p>{item.observacao&&<p className="text-slate-600">{item.observacao}</p>}<time className="text-xs text-slate-500">{new Date(item.ocorridoEm).toLocaleString('pt-BR')}</time></li>)}</ol>}
      {busy&&<p role="status">Processando…</p>}{!busy&&mode==='history'&&!items.length&&!error&&<p className="my-4 text-sm">Nenhum evento registrado.</p>}{error&&<p role="alert" className="my-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-4 flex justify-end gap-3"><button type="button" className="rounded-lg border px-4 py-2" disabled={busy} onClick={()=>setMode(null)}>{mode==='history'?'Fechar':'Cancelar'}</button>{mode!=='history'&&<button type="button" className="ui-button" disabled={busy} onClick={()=>void submit()}>{busy?'Salvando…':'Confirmar'}</button>}</div>
    </dialog>}
  </div>;
}
