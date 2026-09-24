import {userMessage, ApiFailure, normalizeProblem} from '../utils/apiErrors';
import {useState, type FormEvent} from 'react';
import Logo from '../assets/whacri-logo.png';

export default function Provisionamento() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{nome: string; slug: string} | null>(null);
  const [slug, setSlug] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    if (fields.get('senha') !== fields.get('confirmacao')) {
      setError('As senhas não conferem.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/dev/empresas', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-WHACRI-Provisioning-Key': String(fields.get('chave') || '')},
        body: JSON.stringify({
          empresaNome: String(fields.get('empresaNome') || '').trim(), slug,
          administradorNome: String(fields.get('administradorNome') || '').trim(),
          administradorEmail: String(fields.get('administradorEmail') || '').trim(),
          senha: fields.get('senha'),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiFailure(normalizeProblem(response.status, data, response.headers.get('X-Request-Id') || ''));
      setCreated(data.empresa);
      form.reset();
      setSlug('');
    } catch (failure) {
      setError(userMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const input = 'mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100';
  return <main className="min-h-screen bg-slate-50 px-5 py-10 text-slate-900">
    <div className="mx-auto max-w-2xl">
      <header className="mb-8">
        <img src={Logo} alt="WHACRI" className="mb-5 h-16 w-16 rounded-2xl bg-white p-1 shadow-sm" />
        <p className="font-semibold text-sky-700">Painel do desenvolvedor</p>
        <h1 className="mt-2 text-3xl font-bold">Cadastrar empresa</h1>
        <p className="mt-3 text-slate-600">Crie o ambiente da empresa e a conta do administrador para o primeiro acesso.</p>
      </header>
      {created ? <section className="rounded-2xl border border-emerald-200 bg-white p-7" role="status">
        <h2 className="text-xl font-bold text-emerald-800">Empresa cadastrada</h2>
        <p className="mt-3">O administrador de {created.nome} já pode entrar com o e-mail e a senha definidos.</p>
        <a className="mt-5 block break-all font-semibold text-sky-700 underline" href={`/${encodeURIComponent(created.slug)}`}>{window.location.origin}/{created.slug}</a>
        <button type="button" onClick={() => setCreated(null)} className="mt-6 rounded-xl bg-sky-700 px-5 py-3 font-semibold text-white">Cadastrar outra empresa</button>
      </section> : <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {error && <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 text-rose-700">{error}</p>}
        <fieldset disabled={busy} className="space-y-5 disabled:opacity-60">
          <label className="block font-medium">Chave de provisionamento
            <input name="chave" type="password" required minLength={32} autoComplete="off" className={input} />
            <span className="mt-2 block text-sm font-normal text-slate-500">Use a SAAS_PROVISIONING_KEY configurada no backend. A chave autoriza o cadastro e não é salva neste navegador.</span>
          </label>
          <label className="block font-medium">Nome da empresa<input name="empresaNome" required className={input} /></label>
          <label className="block font-medium">Endereço da empresa
            <input name="slug" required pattern="[a-z0-9][a-z0-9\x2D]{1,99}" minLength={2} maxLength={100} value={slug} onChange={e => setSlug(e.target.value.toLowerCase())} placeholder="evehx" className={input} />
            <span className="mt-2 block break-all text-sm font-normal text-slate-500">{window.location.origin}/{slug || 'nome-da-empresa'} · Use letras sem acentos, números e hífens.</span>
          </label>
          <label className="block font-medium">Nome do administrador<input name="administradorNome" required autoComplete="name" className={input} /></label>
          <label className="block font-medium">E-mail do administrador<input name="administradorEmail" type="email" required autoComplete="email" className={input} /></label>
          <label className="block font-medium">Senha do administrador<input name="senha" type="password" required minLength={8} autoComplete="new-password" className={input} /></label>
          <label className="block font-medium">Confirmar senha<input name="confirmacao" type="password" required minLength={8} autoComplete="new-password" className={input} /></label>
          <button className="w-full rounded-xl bg-sky-700 px-5 py-3 font-semibold text-white hover:bg-sky-800" type="submit">{busy ? 'Cadastrando…' : 'Criar empresa e administrador'}</button>
        </fieldset>
      </form>}
      <a href="/" className="mt-6 inline-block text-sm text-slate-600 underline">Voltar ao portal</a>
    </div>
  </main>;
}
