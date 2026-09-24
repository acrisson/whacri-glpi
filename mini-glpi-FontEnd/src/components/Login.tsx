import {userMessage, ApiFailure, normalizeProblem, UserFacingError} from '../utils/apiErrors';
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  TicketCheck,
  MessagesSquare,
  Check,
  Layers,
} from "lucide-react";
import Logo from "../assets/whacri-logo.png";
import { Button, Feedback } from "./ui";
import {workspaceSlug,workspacePath} from '../utils/workspace';
export default function Login({
  onLoginSuccess,
}: {
  onLoginSuccess?: (token: string, user: any) => void;
}) {
  const tenant = workspaceSlug();
  const [company, setCompany] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false);
  const submitting = useRef(false);
  useEffect(() => {
    if (!tenant) return;
    const abort = new AbortController();
    fetch(`/api/saas/empresas/${encodeURIComponent(tenant)}`, {
      signal: abort.signal,
    })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok)
          throw new UserFacingError(
            "Não encontramos este ambiente. Confira o endereço ou entre pelo acesso geral.",
          );
        setCompany(data.nome);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(userMessage(e));
      });
    return () => abort.abort();
  }, [tenant]);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const fields = new FormData(event.currentTarget);
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/saas/accounts/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(fields.get("email")).trim(),
          password: fields.get("senha"),
          tenant: tenant || String(fields.get('tenant') || '').trim() || null,
          remember: fields.get("remember") === "on",
        }),
      });
      const data = await response.json();
      // Preserve scoped legacy accounts whose independent password differs from the global identity.
      if (response.status === 401 && tenant && onLoginSuccess) {
        const legacy = await fetch("/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-WHACRI-Tenant": tenant,
          },
          body: JSON.stringify({
            email: String(fields.get("email")).trim(),
            senha: fields.get("senha"),
          }),
        });
        if (legacy.ok) {
          onLoginSuccess("session", (await legacy.json()).user);
          return;
        }
      }
      if (!response.ok)
        throw new ApiFailure(normalizeProblem(response.status, data, response.headers.get('X-Request-Id') || ''));
      if (data.platformAdmin) {
        window.location.assign("/plataforma");
        return;
      }
      if (!data.tenant) {
        window.location.assign("/ambientes");
        return;
      }
      if (data.tenant === tenant && onLoginSuccess) {
        const me = await fetch("/api/auth/session");
        if (!me.ok)
          throw new UserFacingError(
            "Não foi possível abrir o ambiente. Entre novamente.",
          );
        onLoginSuccess("session", (await me.json()).user);
      } else window.location.assign(workspacePath(data.tenant));
    } catch (e) {
      setError(
        userMessage(e),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="login-shell saas-login">
      <section className="login-story" aria-label="Sobre o WHACRI">
        <a className="saas-brand" href="/planos">
          <img src={Logo} alt="" />
          <span>
            WHACRI<span className="saas-brand-caption">SERVICE DESK</span>
          </span>
        </a>
        <div className="saas-story-content">
          <p className="saas-eyebrow">PESSOAS. CONVERSAS. SOLUÇÕES.</p>
          <h1>O próximo passo de um bom atendimento começa aqui.</h1>
          <p className="saas-story-description">
            Dê à sua equipe um espaço para organizar demandas, acompanhar
            conversas e cuidar de cada solicitação.
          </p>
          <div className="saas-illustration" aria-hidden="true">
            <div className="saas-orbit" />
            <div className="saas-ticket-card">
              <span className="saas-card-icon">
                <TicketCheck size={24} />
              </span>
              <div>
                <strong>Solicitação recebida</strong>
                <span>Uma conversa, todo o contexto.</span>
              </div>
              <Check size={20} />
            </div>
            <div className="saas-thread">
              <span />
              <span />
              <span />
            </div>
            <div className="saas-conversation-card">
              <MessagesSquare size={22} />
              <div>
                <strong>Equipe conectada</strong>
                <span>Do primeiro contato à solução.</span>
              </div>
              <span className="saas-status-dot" />
            </div>
            <div className="saas-workspace-card">
              <Layers size={19} />
              Seu ambiente. Sua operação.
            </div>
          </div>
        </div>
        <p className="saas-story-footer">
          Tecnologia que aproxima equipes e pessoas.
        </p>
      </section>
      <section className="login-panel">
        <div className="saas-login-form">
          <a className="saas-brand saas-mobile-brand" href="/planos">
            <img src={Logo} alt="" />
            <span>WHACRI</span>
          </a>
          <p className="saas-form-kicker">{company || "BEM-VINDO AO WHACRI"}</p>
          <h2>Acesse sua conta</h2>
          <p className="saas-form-description">
            {tenant
              ? "Entre no ambiente da sua empresa."
              : "Seu e-mail conecta você aos seus ambientes de trabalho."}
          </p>
          {error && <Feedback error>{error}</Feedback>}
          <form onSubmit={login} className="saas-form" aria-busy={busy}>
            {!tenant && <label className="ui-label" htmlFor="tenant">Empresa (identificador do ambiente)
              <input id="tenant" name="tenant" className="ui-input" placeholder="nome-da-empresa" maxLength={100} pattern="[a-z0-9][a-z0-9-]*" />
            </label>}
            <label className="ui-label" htmlFor="email">
              E-mail
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="ui-input"
                placeholder="voce@empresa.com"
                maxLength={254}
              />
            </label>
            <label className="ui-label" htmlFor="password">
              Senha
              <span className="relative block">
                <input
                  id="password"
                  name="senha"
                  type={visible ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  className="ui-input pr-12"
                  placeholder="Digite sua senha"
                />
                <button
                  type="button"
                  aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={visible}
                  onClick={() => setVisible(!visible)}
                  className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center text-slate-600"
                >
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </label>
            <div className="saas-form-options">
              <label>
                <input type="checkbox" name="remember" />
                Lembrar de mim
              </label>
              <a href="/recuperar-senha">Esqueci minha senha</a>
            </div>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Entrando…" : "Entrar"}
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </form>
          <p className="saas-signup-link">
            Já se cadastrou e ainda não ativou o ambiente?{" "}
            <a href="/verificar-email">Reenviar confirmação</a>
          </p>
          <p className="saas-signup-link">
            Sua empresa ainda não tem um ambiente?{" "}
            <a href="/cadastro">Criar conta</a>
          </p>
          {tenant && (
            <a href="/login" className="saas-general-login">
              Acessar outra empresa
            </a>
          )}
          <p className="saas-security-note">
            <ShieldCheck size={16} aria-hidden="true" />
            Acesso protegido. Seus dados no ambiente certo.
          </p>
        </div>
      </section>
    </main>
  );
}
