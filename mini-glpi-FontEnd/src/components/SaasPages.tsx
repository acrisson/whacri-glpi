import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import Login from "./Login";
import {workspacePath} from '../utils/workspace';
import Logo from "../assets/whacri-logo.png";
import { Button, Feedback } from "./ui";
import {apiRequest,userMessage} from '../utils/apiErrors';

export async function saasApi(path: string, method = "GET", body?: unknown) {
  return apiRequest("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
function Shell({
  title,
  description,
  children,
  wide = false,
}: {
  title: string;
  description: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <main className="saas-page">
      <header>
        <a className="saas-brand" href="/login">
          <img src={Logo} alt="" />
          <span>WHACRI</span>
        </a>
        <nav aria-label="Acesso">
          <a href="/planos">Conheça a plataforma</a>
          <a href="/login">
            Entrar <ArrowRight size={15} />
          </a>
        </nav>
      </header>
      <section
        className={wide ? "saas-page-content saas-wide" : "saas-page-content"}
      >
        <p className="saas-form-kicker">SEU ESPAÇO DE TRABALHO</p>
        <h1>{title}</h1>
        <p className="saas-form-description">{description}</p>
        {children}
      </section>
    </main>
  );
}
function Field({
  label,
  name,
  type = "text",
  min,
  max,
  auto,
  pattern,
}: {
  label: string;
  name: string;
  type?: string;
  min?: number;
  max?: number;
  auto?: string;
  pattern?: string;
}) {
  return (
    <label className="ui-label">
      {label}
      <input
        name={name}
        type={type}
        className="ui-input"
        required
        minLength={min}
        maxLength={max}
        autoComplete={auto}
        pattern={pattern}
      />
    </label>
  );
}
function AccountForm({ kind }: { kind: string }) {
  const [error, setError] = useState(""),
    [done, setDone] = useState(""),
    [busy, setBusy] = useState(false);
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") || "",
  );
  useEffect(() => {
    if (token) window.history.replaceState(null, "", window.location.pathname);
  }, [token]);
  const signup = kind === "cadastro",
    verify = kind === "verificar-email",
    reset = kind === "redefinir-senha";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    if ((signup || reset) && data.password !== data.confirm) {
      setError("As senhas precisam ser iguais.");
      return;
    }
    setBusy(true);
    try {
      const action = signup
        ? "signup"
        : verify
          ? token ? "verify" : "resend"
          : reset
            ? "reset"
            : "forgot";
      const result = await saasApi(
        "saas/accounts/" + action,
        "POST",
        signup
          ? data
          : (verify && token) || reset
            ? { token, password: data.password }
            : data,
      );
      setDone(result.message);
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell
      title={
        signup
          ? "Um novo espaço para sua equipe"
          : verify
            ? "Confirme seu e-mail"
            : reset
              ? "Crie uma nova senha"
              : "Recupere seu acesso"
      }
      description={
        signup
          ? "Comece pela empresa e pelo responsável. Você confirma o e-mail antes de ativar o ambiente."
          : verify
            ? token ? "Confirme abaixo para ativar seu ambiente." : "Informe o e-mail usado no cadastro para receber um novo link de ativação. Não é necessário cadastrar a empresa novamente."
            : reset
              ? "Sua nova senha será usada nos ambientes vinculados à sua conta."
              : "Informe o e-mail da sua conta. Enviaremos as instruções de recuperação."
      }
    >
      {error && <Feedback error>{error}</Feedback>}
      {done ? (
        <div className="space-y-6">
          <Feedback>{done}</Feedback>
          <a className="ui-button" href="/login">
            Voltar ao login
            <ArrowRight size={18} />
          </a>
        </div>
      ) : (
        <form className="saas-form" onSubmit={submit} aria-busy={busy}>
          {signup && (
            <>
              <Field
                label="Nome da empresa"
                name="company"
                max={160}
                auto="organization"
              />
              <Field label="Seu nome" name="name" max={160} auto="name" />
              <div className="space-y-2">
                <label className="ui-label" htmlFor="workspace-address">
                  Endereço do ambiente
                  <input
                    id="workspace-address"
                    className="ui-input"
                    name="slug"
                    required
                    minLength={2}
                    maxLength={63}
                    pattern={"[a-z0-9][a-z0-9\\x2D]{1,62}"}
                    placeholder="Ex.: resolutto"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-describedby="workspace-address-help"
                    title="Use de 2 a 63 caracteres: letras minúsculas sem acento, números ou hífen (-). Comece com uma letra ou número. Não use espaços, pontos ou barras."
                  />
                </label>
                <div id="workspace-address-help" className="space-y-2 text-sm text-slate-600">
                  <p>Escolha um nome curto e exclusivo para sua empresa no WHACRI. Sua equipe usará esse endereço para acessar o ambiente.</p>
                  <p>Digite apenas o nome, como <strong>resolutto</strong> ou <strong>resolutto-ltda</strong>. Não informe site, e-mail ou endereço físico.</p>
                  <p>Use de 2 a 63 caracteres: letras minúsculas sem acento, números e hífen (-). Comece com uma letra ou número. Não use espaços, pontos ou barras.</p>
                  <p className="break-all">Exemplo de acesso: <strong>{window.location.origin}{workspacePath("resolutto")}</strong></p>
                  <p>Se o nome já estiver em uso, escolha outro, como <strong>resolutto-sp</strong>.</p>
                </div>
              </div>
            </>
          )}
          {!reset && (!verify || !token) && (
            <Field
              label="E-mail profissional"
              name="email"
              type="email"
              max={254}
              auto="email"
            />
          )}
          {(signup || reset) && (
            <>
              <Field
                label="Senha"
                name="password"
                type="password"
                min={8}
                max={72}
                auto="new-password"
              />
              <Field
                label="Confirmar senha"
                name="confirm"
                type="password"
                min={8}
                max={72}
                auto="new-password"
              />
            </>
          )}
          {reset && !token ? (
            <Feedback error>
              Este link está incompleto. Solicite um novo e-mail.
            </Feedback>
          ) : (
            <Button type="submit" disabled={busy}>
              {busy
                ? signup ? "Criando empresa e enviando confirmação…" : "Aguarde…"
                : signup
                  ? "Criar meu ambiente"
                  : verify
                    ? token ? "Confirmar e ativar" : "Reenviar confirmação"
                    : reset
                      ? "Salvar nova senha"
                      : "Enviar instruções"}
              <ArrowRight size={18} />
            </Button>
          )}
          <a href="/login" className="saas-general-login">
            Já tenho uma conta
          </a>
          {(signup || (verify && token)) && (
            <a href="/verificar-email" className="saas-general-login">Reenviar confirmação de cadastro</a>
          )}
        </form>
      )}
    </Shell>
  );
}
function Plans() {
  const [plans, setPlans] = useState<any[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    saasApi("saas/plans")
      .then(setPlans)
      .catch((e) => setError(userMessage(e)));
  }, []);
  return (
    <Shell
      wide
      title="Atendimento organizado. Equipes mais próximas."
      description="Um ambiente para sua empresa acompanhar solicitações, conversas e recursos, do primeiro contato à solução."
    >
      <div className="saas-marketing-banner">
        <ShieldCheck size={30} />
        <div>
          <h2>Comece com 14 dias de avaliação</h2>
          <p>
            Crie seu ambiente e confirme seu e-mail. Sem cobrança automática.
          </p>
        </div>
        <a className="ui-button" href="/cadastro">
          Criar conta
          <ArrowRight size={18} />
        </a>
      </div>
      {error && <Feedback error>{error}</Feedback>}
      <div className="saas-plan-grid">
        {plans.map((p) => (
          <article className="saas-plan-card" key={p.code}>
            <span className="saas-form-kicker">WHACRI</span>
            <h2>{p.name}</h2>
            <p>
              {p.code === "TRIAL"
                ? "Conheça a operação na prática."
                : "Estrutura preparada para acompanhar sua empresa."}
            </p>
            <ul>
              <li>
                <Check size={16} />
                Gestão de chamados
              </li>
              <li>
                <Check size={16} />
                Equipe e inventário
              </li>
              <li>
                <Check size={16} />
                Workflows e relatórios
              </li>
            </ul>
            <a href="/cadastro">
              Iniciar avaliação
              <ArrowRight size={16} />
            </a>
          </article>
        ))}
      </div>
      <p className="text-sm text-slate-600 mt-6">
        Os planos comerciais estão em preparação. Pagamento online e
        diferenciação de limites ainda não estão habilitados.
      </p>
    </Shell>
  );
}
function Workspaces() {
  const [data, setData] = useState<any>(),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  useEffect(() => {
    saasApi("saas/account")
      .then(setData)
      .catch((e) => setError(userMessage(e)));
  }, []);
  async function select(id: string) {
    if (busy) return;
    setBusy(id);
    try {
      const result = await saasApi("saas/select", "POST", { membershipId: id });
      window.location.assign(workspacePath(result.tenant));
    } catch (e) {
      setError(userMessage(e));
      setBusy("");
    }
  }
  return (
    <Shell
      title="Escolha um ambiente"
      description="Você tem acesso apenas aos ambientes vinculados à sua conta."
    >
      {error && <Feedback error>{error}</Feedback>}
      {!data && !error && <Feedback>Carregando seus ambientes…</Feedback>}
      {data && (
        <>
          <label className="ui-label mb-6">
            Buscar ambiente
            <input
              className="ui-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nome da empresa"
            />
          </label>
          <div className="space-y-3">
            {data.workspaces
              .filter((w: any) =>
                w.name.toLowerCase().includes(query.toLowerCase()),
              )
              .map((w: any) => (
                <button
                  key={w.id}
                  onClick={() => select(w.id)}
                  disabled={!!busy}
                  className="saas-workspace-option"
                >
                  <Building2 size={25} />
                  <span>
                    <strong>{w.name}</strong>
                    <small>
                      {(
                        {
                          TENANT_ADMIN: "Administrador",
                          AGENT: "Atendente",
                          CLIENT: "Solicitante",
                        } as any
                      )[w.role] || w.role}
                    </small>
                  </span>
                  <ArrowRight size={18} />
                </button>
              ))}
          </div>
          {data.workspaces.length === 0 && (
            <Feedback>
              Nenhum ambiente ativo está disponível para esta conta.
            </Feedback>
          )}
          <a className="saas-general-login" href="/seguranca">
            Gerenciar sessões
          </a>
        </>
      )}
    </Shell>
  );
}
function Sessions() {
  const [items, setItems] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = () =>
    saasApi("saas/sessions")
      .then(setItems)
      .catch((e) => setError(userMessage(e)));
  useEffect(() => {
    load();
  }, []);
  async function revoke(id?: string) {
    setBusy(true);
    setError("");
    try {
      await saasApi(
        id ? "saas/sessions/" + id : "saas/sessions/revoke-others",
        id ? "DELETE" : "POST",
        id ? undefined : {},
      );
      if (items.find((i) => i.id === id)?.current)
        window.location.assign("/login");
      else await load();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell
      title="Segurança e sessões"
      description="Veja os dispositivos conectados e encerre acessos que não utiliza."
    >
      {error && <Feedback error>{error}</Feedback>}
      <div className="space-y-4">
        {items.map((i) => (
          <article className="saas-session-card" key={i.id}>
            <strong>{i.current ? "Esta sessão" : "Outro dispositivo"}</strong>
            <p className="break-words text-sm text-slate-600">{i.device}</p>
            <p className="text-xs text-slate-500">
              Última atividade: {new Date(i.lastSeenAt).toLocaleString("pt-BR")}
            </p>
            <button
              className="saas-text-button"
              disabled={busy}
              onClick={() => revoke(i.id)}
            >
              Encerrar sessão
            </button>
          </article>
        ))}
      </div>
      <Button
        className="mt-6"
        disabled={busy || items.length < 2}
        onClick={() => revoke()}
      >
        Encerrar outras sessões
      </Button>
      <a className="saas-general-login" href="/ambientes">
        Voltar aos ambientes
      </a>
    </Shell>
  );
}
function Platform() {
  const [items, setItems] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [page, setPage] = useState(0);
  const load = () =>
    saasApi("platform/tenants?page=" + page)
      .then(setItems)
      .catch((e) => setError(userMessage(e)));
  useEffect(() => {
    load();
  }, [page]);
  async function change(id: string, data: object) {
    setBusy(true);
    setError("");
    try {
      await saasApi("platform/tenants/" + id, "PATCH", data);
      await load();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell
      wide
      title="Administração da plataforma"
      description="Gerencie empresas e assinaturas. Este acesso não permite entrar nos chamados dos clientes."
    >
      {error && <Feedback error>{error}</Feedback>}
      <div className="saas-platform-grid">
        {items.map((c) => (
          <article className="saas-plan-card" key={c.id}>
            <span className="saas-form-kicker">
              {c.active ? "ATIVA" : "INATIVA"}
            </span>
            <h2>{c.name}</h2>
            <p>/{c.slug}</p>
            <p>
              {c.users} usuários · {c.tickets} chamados
            </p>
            <p>Assinatura: {c.subscriptionStatus}</p>
            <label className="ui-label">
              Plano
              <select
                className="ui-input"
                value={c.plan}
                disabled={busy}
                onChange={(e) => change(c.id, { plan: e.target.value })}
              >
                {["LEGACY", "TRIAL", "BASIC", "PRO", "BUSINESS"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-3 mt-4">
              <button
                disabled={busy}
                className="saas-text-button"
                onClick={() => change(c.id, { active: !c.active })}
              >
                {c.active ? "Bloquear empresa" : "Desbloquear empresa"}
              </button>
              <button
                disabled={busy}
                className="saas-text-button"
                onClick={() => change(c.id, { trialDays: 14, status: "TRIAL" })}
              >
                Estender trial por 14 dias
              </button>
            </div>
          </article>
        ))}
      </div>
      <div className="flex gap-4 mt-6">
        <Button
          disabled={page === 0 || busy}
          onClick={() => setPage((p) => p - 1)}
        >
          Anterior
        </Button>
        <Button
          disabled={items.length < 50 || busy}
          onClick={() => setPage((p) => p + 1)}
        >
          Próxima
        </Button>
      </div>
      <button
        className="saas-text-button mt-6"
        onClick={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          window.location.assign("/login");
        }}
      >
        <LogOut size={16} />
        Sair da plataforma
      </button>
    </Shell>
  );
}
export default function SaasPages() {
  const route = window.location.pathname.split("/")[1];
  if (route === "login") return <Login />;
  if (route === "planos") return <Plans />;
  if (route === "ambientes") return <Workspaces />;
  if (route === "seguranca") return <Sessions />;
  if (route === "plataforma") return <Platform />;
  return <AccountForm kind={route} />;
}
