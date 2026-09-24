import {userMessage} from '../utils/apiErrors';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2, CheckCircle2, CirclePause, Copy, Inbox, Instagram, Mail,
  MessageCircle, Plus, RefreshCw, Send, Settings2, Ticket, XCircle
} from 'lucide-react';
import type {
  CanalTipo, ConversaOmnichannel, ConversaOmnichannelDetalhe,
  EmpresaOmnichannel, IntegracaoOmnichannel
} from '../types';
import MetaEmbeddedSignup from './MetaEmbeddedSignup';

type Props = {
  isAdmin: boolean;
  getHeaders: (extra?: Record<string, string>) => Record<string, string>;
  onNotification: (message: string, type?: 'success' | 'error' | 'info') => void;
};

type IntegrationForm = {
  empresaId: string;
  tipo: CanalTipo;
  nome: string;
  externalAccountId: string;
  displayAddress: string;
  apiVersion: string;
  accessToken: string;
  appSecret: string;
  smtpHost: string;
  smtpPort: string;
  smtpUsername: string;
  smtpPassword: string;
};

const emptyForm: IntegrationForm = {
  empresaId: '', tipo: 'WHATSAPP', nome: '', externalAccountId: '', displayAddress: '',
  apiVersion: 'v24.0', accessToken: '', appSecret: '', smtpHost: '', smtpPort: '587',
  smtpUsername: '', smtpPassword: ''
};

const channelLabel: Record<CanalTipo, string> = {
  WHATSAPP: 'WhatsApp Business', INSTAGRAM: 'Instagram profissional', GMAIL: 'Gmail',
  MICROSOFT: 'Microsoft 365', IMAP: 'E-mail IMAP/SMTP'
};

const channelColor: Record<CanalTipo, string> = {
  WHATSAPP: 'bg-emerald-100 text-emerald-700', INSTAGRAM: 'bg-fuchsia-100 text-fuchsia-700',
  GMAIL: 'bg-rose-100 text-rose-700', MICROSOFT: 'bg-sky-100 text-sky-700', IMAP: 'bg-amber-100 text-amber-700'
};

const ChannelIcon = ({ type, size = 18 }: { type: CanalTipo; size?: number }) => {
  if (type === 'WHATSAPP') return <MessageCircle size={size} />;
  if (type === 'INSTAGRAM') return <Instagram size={size} />;
  return <Mail size={size} />;
};

export default function Omnichannel({ isAdmin, getHeaders, onNotification }: Props) {
  const [tab, setTab] = useState<'atendimento' | 'canais'>(isAdmin ? 'canais' : 'atendimento');
  const [empresas, setEmpresas] = useState<EmpresaOmnichannel[]>([]);
  const [integracoes, setIntegracoes] = useState<IntegracaoOmnichannel[]>([]);
  const [conversas, setConversas] = useState<ConversaOmnichannel[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<ConversaOmnichannelDetalhe | null>(null);
  const [resposta, setResposta] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showIntegrationForm, setShowIntegrationForm] = useState(false);
  const [form, setForm] = useState<IntegrationForm>(emptyForm);

  const api = async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
    const response = await fetch(url, {
      ...init,
      headers: getHeaders({ ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers as Record<string, string> || {}) })
    });
    const data = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.message || data?.error || 'Não foi possível concluir a operação');
    return data as T;
  };

  const load = async () => {
    setLoading(true);
    try {
      const [conversationData, companyData, integrationData] = await Promise.all([
        api<ConversaOmnichannel[]>('/api/omnichannel/conversas'),
        isAdmin ? api<EmpresaOmnichannel[]>('/api/omnichannel/empresas') : Promise.resolve([]),
        isAdmin ? api<IntegracaoOmnichannel[]>('/api/omnichannel/integracoes') : Promise.resolve([])
      ]);
      setConversas(conversationData);
      setEmpresas(companyData);
      setIntegracoes(integrationData);
      if (companyData.length && !form.empresaId) setForm(current => ({ ...current, empresaId: String(companyData[0].id) }));
      if (!selectedId && conversationData.length) setSelectedId(conversationData[0].id);
    } catch (error) {
      onNotification(userMessage(error), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!selectedId) { setDetalhe(null); return; }
    api<ConversaOmnichannelDetalhe>(`/api/omnichannel/conversas/${selectedId}`)
      .then(setDetalhe)
      .catch(error => onNotification(userMessage(error), 'error'));
  }, [selectedId]);

  const metrics = useMemo(() => ({
    abertas: conversas.filter(item => item.aberta).length,
    ativas: integracoes.filter(item => item.status === 'ATIVA').length,
    canais: new Set(conversas.map(item => item.canal)).size
  }), [conversas, integracoes]);

  const saveIntegration = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, empresaId: Number(form.empresaId), smtpPort: Number(form.smtpPort || 587) };
      await api('/api/omnichannel/integracoes', { method: 'POST', body: JSON.stringify(payload) });
      setShowIntegrationForm(false);
      setForm({ ...emptyForm, empresaId: form.empresaId });
      await load();
      onNotification('Canal salvo. Confira o webhook e depois clique em Ativar.');
    } catch (error) { onNotification(userMessage(error), 'error'); }
    finally { setSaving(false); }
  };

  const changeStatus = async (item: IntegracaoOmnichannel) => {
    try {
      const action = item.status === 'ATIVA' ? 'pausar' : 'ativar';
      await api(`/api/omnichannel/integracoes/${item.id}/${action}`, { method: 'POST' });
      await load();
      onNotification(action === 'ativar' ? 'Canal ativado' : 'Canal pausado');
    } catch (error) { onNotification(userMessage(error), 'error'); }
  };

  const sendReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId || !resposta.trim()) return;
    setSaving(true);
    try {
      const updated = await api<ConversaOmnichannelDetalhe>(`/api/omnichannel/conversas/${selectedId}/respostas`, {
        method: 'POST', body: JSON.stringify({ texto: resposta.trim() })
      });
      setDetalhe(updated);
      setResposta('');
      await load();
      const failed = updated.mensagens.at(-1)?.status === 'ERRO';
      onNotification(failed ? 'A mensagem não foi enviada. Confira a credencial do canal.' : 'Resposta enviada pelo canal de origem', failed ? 'error' : 'success');
    } catch (error) { onNotification(userMessage(error), 'error'); }
    finally { setSaving(false); }
  };

  return (
    <div className="p-4 md:p-7 space-y-5 min-h-[calc(100vh-4rem)] bg-slate-50">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-600">WHACRI Empresas</p>
          <h1 className="text-2xl font-black text-slate-950 mt-1">Central de Atendimento Omnichannel</h1>
          <p className="text-sm text-slate-500 mt-1">Mensagens viram chamados e as respostas voltam pelo mesmo canal.</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Atualizar
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: 'Conversas abertas', value: metrics.abertas, icon: Inbox, color: 'text-sky-600 bg-sky-50' },
          { label: 'Canais ativos', value: metrics.ativas, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
          { label: 'Canais em uso', value: metrics.canais, icon: MessageCircle, color: 'text-violet-600 bg-violet-50' }
        ].map(item => <div key={item.label} className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-4">
          <span className={`p-3 rounded-xl ${item.color}`}><item.icon size={21} /></span>
          <div><p className="text-2xl font-black text-slate-950">{item.value}</p><p className="text-xs text-slate-500">{item.label}</p></div>
        </div>)}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button onClick={() => setTab('atendimento')} className={`px-4 py-3 text-sm font-bold border-b-2 cursor-pointer ${tab === 'atendimento' ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500'}`}>Atendimento</button>
        {isAdmin && <button onClick={() => setTab('canais')} className={`px-4 py-3 text-sm font-bold border-b-2 cursor-pointer ${tab === 'canais' ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500'}`}>Canais da empresa</button>}
      </div>

      {tab === 'atendimento' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] bg-white border border-slate-200 rounded-2xl overflow-hidden min-h-[570px]">
          <div className="border-r border-slate-200 overflow-y-auto max-h-[650px]">
            <div className="p-4 border-b border-slate-200"><p className="font-black text-slate-900">Caixa de entrada</p><p className="text-xs text-slate-500">{conversas.length} conversas</p></div>
            {conversas.map(item => <button key={item.id} onClick={() => setSelectedId(item.id)} className={`w-full text-left p-4 border-b border-slate-100 hover:bg-slate-50 cursor-pointer ${selectedId === item.id ? 'bg-sky-50' : ''}`}>
              <div className="flex items-start gap-3">
                <span className={`p-2 rounded-xl ${channelColor[item.canal]}`}><ChannelIcon type={item.canal} /></span>
                <div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><p className="text-sm font-bold text-slate-900 truncate">{item.contatoNome}</p><span className="text-[10px] text-slate-400">#{item.chamadoId}</span></div><p className="text-xs text-slate-500 truncate mt-1">{item.ultimaMensagem}</p></div>
              </div>
            </button>)}
            {!loading && !conversas.length && <div className="p-8 text-center text-sm text-slate-400">As novas mensagens aparecerão aqui.</div>}
          </div>

          <div className="flex flex-col min-w-0">
            {detalhe ? <>
              <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div><p className="font-black text-slate-950">{detalhe.conversa.contatoNome}</p><p className="text-xs text-slate-500">{channelLabel[detalhe.conversa.canal]} · {detalhe.conversa.contatoEndereco}</p></div>
                <div className="flex items-center gap-2"><span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 rounded-lg text-xs font-bold text-slate-600"><Ticket size={14} /> Chamado #{detalhe.conversa.chamadoId}</span></div>
              </div>
              <div className="flex-1 p-5 bg-slate-50 overflow-y-auto max-h-[500px] space-y-3">
                {detalhe.mensagens.map(message => <div key={message.id} className={`flex ${message.direcao === 'SAIDA' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[78%] rounded-2xl px-4 py-3 shadow-sm ${message.direcao === 'SAIDA' ? 'bg-sky-600 text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-md'}`}>
                    <p className="text-sm whitespace-pre-wrap">{message.texto}</p>
                    <p className={`text-[10px] mt-1.5 ${message.direcao === 'SAIDA' ? 'text-sky-100' : 'text-slate-400'}`}>{new Date(message.data).toLocaleString('pt-BR')} · {message.status}</p>
                    {message.erro && <p className="text-[11px] mt-1 text-rose-200">{message.erro}</p>}
                  </div>
                </div>)}
              </div>
              <form onSubmit={sendReply} className="p-4 border-t border-slate-200 flex gap-3">
                <textarea value={resposta} onChange={event => setResposta(event.target.value)} disabled={!detalhe.conversa.aberta || saving} rows={2} placeholder="Digite a resposta para enviar pelo mesmo canal..." className="flex-1 resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-sky-200" />
                <button disabled={!resposta.trim() || saving || !detalhe.conversa.aberta} className="self-stretch px-5 rounded-xl bg-sky-600 text-white disabled:opacity-40 font-bold cursor-pointer"><Send size={19} /></button>
              </form>
            </> : <div className="flex-1 flex flex-col items-center justify-center text-center p-10 text-slate-400"><Inbox size={42} className="mb-3" /><p className="font-bold text-slate-600">Selecione uma conversa</p><p className="text-sm">O histórico e o chamado relacionado serão exibidos aqui.</p></div>}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-3"><Building2 size={19} className="text-sky-600" /><h2 className="font-black text-slate-950">Empresa atual</h2></div>
            {empresas[0] && <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3"><p className="font-bold text-slate-900">{empresas[0].nome}</p><p className="text-xs text-slate-500 mt-1">whacri.com/{empresas[0].slug}</p></div>}
          </section>

          {isAdmin && (
            <MetaEmbeddedSignup
              getHeaders={getHeaders}
              onConnected={load}
              onNotification={onNotification}
            />
          )}

          <section className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3 mb-4"><div className="flex items-center gap-2"><Settings2 size={19} className="text-sky-600" /><h2 className="font-black text-slate-950">Canais conectados</h2></div><button onClick={() => setShowIntegrationForm(value => !value)} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 text-white rounded-xl text-sm font-bold cursor-pointer"><Plus size={16} /> Configuração manual</button></div>

            {showIntegrationForm && <form onSubmit={saveIntegration} className="mb-5 p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-3">
              <select required value={form.empresaId} onChange={event => setForm(current => ({ ...current, empresaId: event.target.value }))} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"><option value="">Selecione a empresa</option>{empresas.map(item => <option key={item.id} value={item.id}>{item.nome}</option>)}</select>
              <select value={form.tipo} onChange={event => setForm(current => ({ ...current, tipo: event.target.value as CanalTipo }))} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm">{Object.entries(channelLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              <input required value={form.nome} onChange={event => setForm(current => ({ ...current, nome: event.target.value }))} placeholder="Nome desta conexão" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
              <input value={form.displayAddress} onChange={event => setForm(current => ({ ...current, displayAddress: event.target.value }))} placeholder="Número, @perfil ou e-mail exibido" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
              {form.tipo !== 'IMAP' ? <>
                <input required value={form.externalAccountId} onChange={event => setForm(current => ({ ...current, externalAccountId: event.target.value }))} placeholder="ID da conta / Phone Number ID" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
                <input required type="password" value={form.accessToken} onChange={event => setForm(current => ({ ...current, accessToken: event.target.value }))} placeholder="Access token OAuth/API" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
                {(form.tipo === 'WHATSAPP' || form.tipo === 'INSTAGRAM') && <input required type="password" value={form.appSecret} onChange={event => setForm(current => ({ ...current, appSecret: event.target.value }))} placeholder="Meta App Secret" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm md:col-span-2" />}
              </> : <>
                <input required value={form.smtpHost} onChange={event => setForm(current => ({ ...current, smtpHost: event.target.value }))} placeholder="Servidor SMTP" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
                <input required value={form.smtpPort} onChange={event => setForm(current => ({ ...current, smtpPort: event.target.value }))} placeholder="Porta SMTP" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
                <input required value={form.smtpUsername} onChange={event => setForm(current => ({ ...current, smtpUsername: event.target.value }))} placeholder="Usuário SMTP" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
                <input required type="password" value={form.smtpPassword} onChange={event => setForm(current => ({ ...current, smtpPassword: event.target.value }))} placeholder="Senha de aplicativo SMTP" className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
              </>}
              <div className="md:col-span-2 flex justify-end gap-2"><button type="button" onClick={() => setShowIntegrationForm(false)} className="px-4 py-2 text-sm font-bold text-slate-600">Cancelar</button><button disabled={saving || !empresas.length} className="px-5 py-2 rounded-xl bg-sky-600 text-white text-sm font-bold cursor-pointer">Salvar canal</button></div>
            </form>}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {integracoes.map(item => <div key={item.id} className="border border-slate-200 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3"><div className="flex gap-3"><span className={`p-2.5 rounded-xl ${channelColor[item.tipo]}`}><ChannelIcon type={item.tipo} size={20} /></span><div><p className="font-black text-slate-900">{item.nome}</p><p className="text-xs text-slate-500">{item.empresa.nome} · {channelLabel[item.tipo]}</p></div></div><span className={`text-[10px] font-black px-2 py-1 rounded-full ${item.status === 'ATIVA' ? 'bg-emerald-100 text-emerald-700' : item.status === 'ERRO' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>{item.status}</span></div>
                <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3"><p className="text-[10px] uppercase font-bold tracking-wide text-slate-400">URL pública do webhook</p><div className="flex items-center gap-2 mt-1"><code className="text-[11px] text-slate-600 truncate flex-1">{item.webhookUrl}</code><button onClick={() => navigator.clipboard.writeText(item.webhookUrl)} title="Copiar webhook" className="text-slate-500 cursor-pointer"><Copy size={15} /></button></div></div>
                {item.ultimoErro && <p className="mt-2 text-xs text-rose-600">{item.ultimoErro}</p>}
                <button onClick={() => changeStatus(item)} className={`mt-3 inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${item.status === 'ATIVA' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{item.status === 'ATIVA' ? <><CirclePause size={15} /> Pausar</> : <><CheckCircle2 size={15} /> Ativar</>}</button>
              </div>)}
              {!integracoes.length && <div className="xl:col-span-2 p-8 text-center border border-dashed border-slate-300 rounded-2xl text-sm text-slate-400"><XCircle size={28} className="mx-auto mb-2" />Nenhum canal configurado.</div>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
