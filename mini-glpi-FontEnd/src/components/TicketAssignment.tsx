import {userMessage} from '../utils/apiErrors';
import {useEffect, useRef, useState} from 'react';
import type {Chamado} from '../types';
import SupportLevelControl from './SupportLevelControl';
import {workspaceSlug} from '../utils/workspace';

export async function ticketApi(path: string, method = 'GET', body?: unknown) {
  const tenant = workspaceSlug();
  const response = await fetch('/api/chamados/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(tenant ? {'X-WHACRI-Tenant': tenant} : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || data.error || 'Não foi possível concluir a atribuição. Tente novamente.');
  return data;
}

export default function TicketAssignment({ticket, role, onChanged, notify}: {
  ticket: Chamado; role: string; onChanged: () => Promise<void> | void;
  notify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [mode, setMode] = useState<'assign' | 'history' | 'remove' | null>(null);
  const [search, setSearch] = useState(''), [page, setPage] = useState(0);
  const [items, setItems] = useState<any[]>([]), [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const admin = role === 'ADMIN', technician = role === 'TECNICO';
  const active = !['RESOLVIDO', 'FECHADO'].includes(ticket.status);
  useEffect(() => {
    if (mode) dialog.current?.showModal();
    return () => dialog.current?.close();
  }, [mode]);
  useEffect(() => {
    if (mode !== 'assign' && mode !== 'history') return;
    let cancelled = false; setLoading(true); setError(''); setItems([]);
    const timer = setTimeout(() => {
      ticketApi(mode === 'assign' ? `technicians?search=${encodeURIComponent(search)}&page=${page}` : `${ticket.id}/assignments?page=${page}`)
        .then(data => { if (!cancelled) setItems(data); })
        .catch(e => { if (!cancelled) setError(userMessage(e)); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, mode === 'assign' ? 250 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [mode, search, page, ticket.id, ticket.tecnicoResponsavel?.id]);
  const open = (next: typeof mode) => { setError(''); setNotice(''); setPage(0); setSearch(''); setSelected(''); setMode(next); };
  async function change(action: 'claim' | 'assign' | 'remove') {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try {
      await ticketApi(`${ticket.id}/${action === 'claim' ? 'claim' : 'assignment'}`, action === 'claim' ? 'POST' : 'PATCH', action === 'claim' ? undefined : {technicianId: action === 'remove' ? null : Number(selected)});
      const message = action === 'claim' ? 'Chamado atribuído a você.' : action === 'remove' ? 'Responsável removido.' : 'Responsável atualizado.';
      setMode(null); setNotice(message); notify?.(message, 'success');
      await onChanged();
    } catch (e) {
      const message = userMessage(e);
      setError(message); notify?.(message, 'error'); await onChanged();
    } finally { setBusy(false); busyRef.current = false; }
  }
  return <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3" aria-label={`Atendimento do chamado ${ticket.id}`}>
    <SupportLevelControl ticket={ticket} role={role} onChanged={onChanged} notify={notify}/>
    <div className="border-t border-slate-200 pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-xs text-slate-600">Responsável</strong>
      <span className={ticket.tecnicoResponsavel ? 'text-sm font-semibold text-slate-900' : 'rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900'}>{ticket.tecnicoResponsavel?.nome || 'Não atribuído'}</span>
    </div>
    <div className="flex flex-wrap gap-2 text-xs">
      {technician && active && !ticket.tecnicoResponsavel && <button type="button" disabled={busy} onClick={() => void change('claim')} className="ui-button">{busy ? 'Assumindo…' : 'Assumir chamado'}</button>}
      {admin && active && <button type="button" disabled={busy} onClick={() => open('assign')} className="ui-button">{ticket.tecnicoResponsavel ? 'Alterar responsável' : 'Atribuir técnico'}</button>}
      {admin && active && ticket.tecnicoResponsavel && <button type="button" disabled={busy} onClick={() => open('remove')} className="text-rose-700 underline">Remover responsável</button>}
      <button type="button" onClick={() => open('history')} className="text-sky-700 underline">Histórico de atribuições</button>
    </div>
    {!mode && error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
    {!mode && notice && <p role="status" className="text-xs text-emerald-700">{notice}</p>}
    </div>
    {mode && <dialog ref={dialog} className="ui-dialog w-full max-w-lg" aria-label={mode === 'history' ? 'Histórico de atribuições' : 'Atribuir chamado'} onCancel={event => { if (busy) event.preventDefault(); else setMode(null); }}>
      <h2 className="text-lg font-bold">{mode === 'history' ? 'Histórico de atribuições' : mode === 'remove' ? 'Remover responsável' : 'Atribuir chamado'}</h2>
      <p className="my-2 text-sm text-slate-600">#{ticket.id} · {ticket.titulo}</p>
      {mode === 'remove' && <p className="my-4">Remover {ticket.tecnicoResponsavel?.nome}? O chamado ficará disponível para outro técnico.</p>}
      {mode === 'assign' && <>
        <label className="ui-label">Pesquisar técnico<input autoFocus className="ui-input" value={search} maxLength={100} onChange={e => { setSearch(e.target.value); setPage(0); setSelected(''); }} /></label>
        <fieldset disabled={busy || loading} className="my-4 space-y-2"><legend className="sr-only">Técnicos disponíveis</legend>
          {items.map(user => <label key={user.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm"><input type="radio" name={`technician-${ticket.id}`} value={user.id} checked={selected === String(user.id)} onChange={e => setSelected(e.target.value)} />{user.nome}</label>)}
        </fieldset>
      </>}
      {mode === 'history' && <ol className="my-4 space-y-4 max-h-80 overflow-auto">{items.map(item => <li key={item.id} className="border-l-2 border-sky-200 pl-3 text-sm">
        <p className="font-semibold">{item.autorNome} · {item.action === 'TICKET_CLAIMED' ? 'Assumiu o chamado' : item.action === 'TICKET_UNASSIGNED' ? 'Removeu o responsável' : 'Alterou o responsável'}</p>
        <p>{item.anteriorNome || 'Não atribuído'} → {item.novoNome || 'Não atribuído'}</p>
        <time dateTime={item.occurredAt} className="text-xs text-slate-500">{new Date(item.occurredAt).toLocaleString('pt-BR')}</time>
      </li>)}</ol>}
      {loading && <p role="status">Carregando…</p>}
      {!loading && !items.length && !error && mode !== 'remove' && <p className="my-4 text-sm">{mode === 'assign' ? 'Nenhum técnico disponível nesta pesquisa.' : 'Nenhuma atribuição registrada.'}</p>}
      {error && <p role="alert" className="my-3 text-rose-700">{error}</p>}
      {mode !== 'remove' && <div className="flex justify-between gap-2 my-4 text-sm"><button type="button" disabled={!page || loading || busy} onClick={() => { setPage(page - 1); setSelected(''); }}>Anterior</button><span>Página {page + 1}</span><button type="button" disabled={items.length < 20 || loading || busy} onClick={() => { setPage(page + 1); setSelected(''); }}>Próxima</button></div>}
      <div className="flex justify-end gap-3 mt-4"><button type="button" disabled={busy} onClick={() => setMode(null)} className="ui-button">{mode === 'history' ? 'Fechar' : 'Cancelar'}</button>
        {mode !== 'history' && <button type="button" disabled={busy || mode === 'assign' && (!selected || loading)} onClick={() => void change(mode === 'remove' ? 'remove' : 'assign')} className="ui-button">{busy ? 'Salvando…' : mode === 'remove' ? 'Remover' : 'Atribuir'}</button>}
      </div>
    </dialog>}
  </section>;
}
