import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
const base = "http://127.0.0.1:13000";
const outbox = "../Back-glpi/.private/saas-e2e";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const context = await browser.newContext({
  viewport: { width: 1366, height: 900 },
});
const page = await context.newPage();
const report = { checks: [], accessibility: [], errors: [] };
page.on("pageerror", (e) => report.errors.push(e.message));
await fs.mkdir("test-results/saas", { recursive: true });
async function visual(name) {
  for (const width of [375, 768, 1366, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw new Error("Overflow em " + name + " " + width);
    await page.screenshot({
      path: `test-results/saas/${name}-${width}.png`,
      fullPage: true,
    });
  }
  const violations = (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations;
  report.accessibility.push({
    screen: name,
    violations: violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.html),
    })),
  });
  report.checks.push(name + ": sem overflow nas quatro larguras");
}
async function mailLink(email, purpose) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const names = await fs.readdir(outbox).catch(() => []);
    for (const name of names.reverse()) {
      const content = await fs.readFile(outbox + "/" + name, "utf8");
      if (
        content.includes("Para: " + email) &&
        content.includes("/" + purpose + "#")
      )
        return content.match(/http:\/\/127\.0\.0\.1:13000\/[^\s]+/)[0];
    }
    await page.waitForTimeout(250);
  }
  throw new Error("Mensagem de teste não entregue na caixa local.");
}
async function login(email, password) {
  await page.goto(base + "/login");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}
try {
  await page.goto(base + "/login");
  await visual("login");
  await page.goto(base + "/cadastro");
  await visual("cadastro");
  const id = Date.now(),
    email = `saas-${id}@example.com`,
    slug = `saas-${id}`;
  await page
    .getByLabel("Nome da empresa", { exact: true })
    .fill("Empresa de validação");
  await page
    .getByLabel("Seu nome", { exact: true })
    .fill("Administrador de teste");
  await page.getByLabel("Endereço do ambiente", { exact: true }).fill(slug);
  await page.getByLabel("E-mail profissional", { exact: true }).fill(email);
  await page
    .getByLabel("Senha", { exact: true })
    .fill("Validation-password-123");
  await page
    .getByLabel("Confirmar senha", { exact: true })
    .fill("Validation-password-123");
  await page.getByRole("button", { name: "Criar meu ambiente" }).click();
  await page
    .getByText("Confira seu e-mail para ativar o ambiente.", { exact: true })
    .waitFor();
  report.checks.push("Cadastro com envio à caixa privada DEV");
  await page.goto(await mailLink(email, "verificar-email"));
  await page.getByRole("button", { name: "Confirmar e ativar" }).click();
  await page
    .getByText(
      "E-mail confirmado. Seu ambiente está pronto para o primeiro acesso.",
      { exact: true },
    )
    .waitFor();
  report.checks.push("Confirmação de e-mail ativa empresa e administrador");
  await login(email, "Validation-password-123");
  await page.waitForURL(base + "/" + slug);
  await page
    .getByText("Seu ambiente está pronto para começar", { exact: true })
    .waitFor();
  await page.waitForTimeout(1800);
  await visual("dashboard");
  if (await page.evaluate(() => !!localStorage.getItem("glpi_auth_token")))
    throw new Error("Credencial no armazenamento local");
  const cookies = await context.cookies();
  if (
    !cookies.some(
      (c) => c.name === "whacri.sid" && c.httpOnly && c.sameSite === "Strict",
    )
  )
    throw new Error("Cookie inseguro");
  report.checks.push("Login de ambiente único e onboarding real");
  const operation = await page.evaluate(async () => {
    const created = await fetch("/api/chamados", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titulo: "Chamado de teste SaaS",
        descricao: "Validação PostgreSQL",
        prioridade: "MEDIA",
      }),
    });
    const ticket = await created.json();
    if (!created.ok) return { create: created.status };
    const comment = await fetch(`/api/chamados/${ticket.id}/comentarios`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensagem: "Comentário preservado" }),
    });
    return { create: created.status, comment: comment.status };
  });
  if (operation.create !== 200 || operation.comment !== 200)
    throw new Error("Chamado/comentário: " + JSON.stringify(operation));
  report.checks.push("Chamado e comentário existentes preservados");
  await page.goto(base + "/seguranca");
  await page.getByText("Esta sessão", { exact: true }).waitFor();
  await visual("sessoes");
  await page
    .getByRole("button", { name: "Encerrar sessão", exact: true })
    .click();
  await page.waitForURL(base + "/login");
  report.checks.push("Revogação da sessão atual pelo painel");
  await page.goto(base + "/recuperar-senha");
  await page.getByLabel("E-mail profissional", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Enviar instruções" }).click();
  await page
    .getByText(
      "Se os dados estiverem cadastrados, você receberá as instruções por e-mail.",
      { exact: true },
    )
    .waitFor();
  await page.goto(await mailLink(email, "redefinir-senha"));
  await page.getByLabel("Senha", { exact: true }).fill("Changed-password-456");
  await page
    .getByLabel("Confirmar senha", { exact: true })
    .fill("Changed-password-456");
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await page
    .getByText("Senha redefinida. Entre novamente em seus dispositivos.", {
      exact: true,
    })
    .waitFor();
  await login(email, "Changed-password-456");
  await page.waitForURL(base + "/" + slug);
  report.checks.push("Recuperação de senha e novo login");
  await login("legacy@example.com", "Validation-password-123");
  await page.waitForURL(base + "/ambientes");
  await page.getByRole("button", { name: /preservada-a/ }).waitFor();
  await visual("ambientes");
  await page.getByRole("button", { name: /preservada-b/ }).click();
  await page.waitForURL(base + "/preservada-b");
  report.checks.push("Duas empresas legadas preservadas e seleção validada");
  await page.getByRole('heading',{name:'Acesse sua conta',exact:true}).waitFor({state:'hidden'});
  const websocketClosed=await page.evaluate(async()=>{
    const socket=new WebSocket('ws://127.0.0.1:13000/ws/updates?tenant=preservada-b');
    await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;setTimeout(()=>reject(new Error('WebSocket timeout')),8000);});
    const closed=new Promise(resolve=>{socket.onclose=()=>resolve(true);setTimeout(()=>resolve(false),5000);});
    const logout=await fetch('/api/auth/logout',{method:'POST'});
    if(logout.status!==204)return false;
    return closed;
  });
  if(!websocketClosed)throw new Error('WebSocket não foi revogado no logout');
  report.checks.push('WebSocket autenticado fechado ao encerrar a sessão');
  await login("platform@example.com", "Platform-test-password-123");
  await page.waitForURL(base + "/plataforma");
  await page
    .getByRole("heading", { name: "preservada-a", exact: true })
    .waitFor();
  await visual("plataforma");
  report.checks.push(
    "Painel exclusivo da plataforma com empresas reais do banco de teste",
  );
  await page.goto(base + "/planos");
  await visual("planos");
  if (report.errors.length) throw new Error("Erros JavaScript capturados");
  if (report.accessibility.some((s) => s.violations.length))
    throw new Error("Violações de acessibilidade detectadas");
} catch (error) {
  report.failure = error.message;
  await page.screenshot({
    path: "test-results/saas/failure.png",
    fullPage: true,
  });
  process.exitCode = 1;
} finally {
  await fs.writeFile(
    "test-results/saas/report.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}
