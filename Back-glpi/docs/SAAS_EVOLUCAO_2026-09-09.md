# Evolução SaaS com preservação das funcionalidades

## Escopo e decisão

Implementação de 09/09/2026 no projeto existente. O pedido foi tratado como evolução incremental: chamados, comentários, inventário, centros de custo, usuários, workflows e integrações mantêm seus endpoints e IDs. O login foi reformulado conforme solicitado, com identidade visual WHACRI original. Não houve deploy, alteração de credenciais reais ou execução de migrations no banco do usuário.

## Arquitetura antes

- Spring Boot + PostgreSQL; `omni_empresas` é a empresa raiz.
- `usuario` representa uma pessoa dentro de uma empresa, com email/senha/papel próprios.
- Node/Express funciona como BFF para React/Vite, com sessão HttpOnly e CSRF.
- O login dependia do slug; credenciais Basic eram mantidas criptografadas apenas na sessão do Node.
- Existiam provisionamento por chave, isolamento por `empresa_id` e permissões ADMIN/TECNICO/USUARIO.

## Arquitetura depois

Acrescentados `saas_account` (identidade global), `saas_membership` (vínculo com o usuário operacional de um tenant), `saas_tenant_profile` (UUID público, configuração e assinatura), `saas_access_session` e `saas_action_token`.

Uma identidade pode ter vários memberships. Os dados operacionais continuam ligados ao mesmo `usuario` e à mesma empresa; não foi feito merge de usuários, reatribuição de chamados ou troca de IDs. As entidades antigas com IDs sequenciais continuam protegidas por autorização; não houve migração geral para UUID.

O novo login emite uma sessão opaca. A API guarda somente seu hash; o Node guarda o token criptografado e entrega ao navegador somente um cookie de sessão HttpOnly. Nenhum bearer é enviado ao React. A seleção de ambiente verifica ownership do membership no backend e troca a sessão anterior por outra vinculada ao tenant escolhido. As chamadas existentes passam a usar esse contexto.

O login Basic por empresa permanece para compatibilidade. Contas antigas com o mesmo email só são vinculadas automaticamente quando a senha apresentada comprova acesso a cada uma. Se os passwords legados diferem, o acesso específico da empresa continua disponível; não se concede acesso cruzado apenas por coincidência de email. A alteração da senha local por um administrador invalida o vínculo comprovado anterior e suas sessões.

## Mapa de dados e isolamento

| Domínio | Vínculo existente preservado |
| --- | --- |
| Usuários, chamados, equipamentos, centros de custo, notas e relatórios | `empresa_id` |
| Anexos e comentários | Chamado proprietário, autorizado antes da leitura/escrita |
| Definições de workflow | Empresa; etapas e transições pertencem à definição |
| Instâncias, tarefas e histórico de workflow | Definição/instância autorizada e ator autenticado |
| Contatos e integrações Omnichannel | Empresa |
| Conversas e mensagens | Empresa da conversa/integração |
| Sessões SaaS | Identidade + membership selecionado |
| Configurações comerciais | Perfil UUID ligado à empresa existente |

O banco permanece compartilhado. Não foi implementado database-per-tenant ou RLS. O tenant enviado pelo cliente não substitui o membership autenticado. O administrador da plataforma usa uma identidade exclusiva e não obtém acesso aos chamados dos clientes. Não foi criada impersonation.

## Cadastro e primeiro acesso

1. `/planos` apresenta a plataforma e a avaliação; não há cobrança ou checkout fictício.
2. `/cadastro` solicita empresa, responsável, email, senha e slug.
3. Cria empresa e usuário inicialmente inativos, perfil de trial pendente e membership.
4. Envia confirmação por SMTP configurado ou caixa de arquivos privada no perfil DEV explícito.
5. `/verificar-email#token=...` exige confirmação pelo usuário; o token não é consumido por um GET/scanner de links.
6. A confirmação ativa empresa, administrador e avaliação, e configura o workflow padrão existente.
7. No dashboard, um checklist usa dados reais de usuário atendente, centro de custo e chamado. Pode ser ocultado pelo administrador.

O painel antigo `/dev/empresas` continua disponível para provisionamento autorizado pela chave. Ele não depende do novo fluxo público de email.

## Login, recuperação e sessões

- `/login`: email/senha; um membership ativo entra diretamente, vários levam a `/ambientes`.
- `/{slug}`: autenticação restrita ao ambiente indicado.
- `/w/{slug}`: alternativa para empresas antigas com nomes que coincidam com rotas reservadas.
- `VITE_SAAS_BASE_DOMAIN` prepara identificação de subdomínios; a validação real permanece no backend. Exige rebuild, DNS wildcard, TLS e proxy adequados. Domínios personalizados não foram implementados.
- `/recuperar-senha` → email genérico → token aleatório/hash/20 minutos → `/redefinir-senha` → troca de senha e revogação de sessões e dos demais tokens de reset.
- A recuperação automática é para identidades SaaS existentes. Usuários legados que ainda não fizeram o primeiro login na nova camada continuam usando a redefinição pelo administrador existente.
- `/seguranca`: lista sessões próprias, revoga uma ou todas as outras. Exibe user agent, criação e última atividade, sem coletar IP adicional no novo modelo.
- Sessão comum: até 8 horas, com inatividade de 30 minutos. “Lembrar de mim”: até 7 dias. São sessões opacas revogáveis, não JWT com refresh token.
- Logout remove a sessão do Node e revoga o acesso da API. WebSocket Node verifica a sessão no handshake e antes de enviar eventos; também revalida periodicamente e fecha no logout local. A API fecha WebSockets associados às sessões SaaS revogadas.

## Permissões e administração da plataforma

`Permissions` centraliza permissões granulares e adiciona authorities aos papéis existentes, preservando ADMIN/TECNICO/USUARIO. Na apresentação SaaS correspondem a TENANT_ADMIN/AGENT/CLIENT. O backend continua validando os controles existentes, e as novas operações de configuração exigem permissão `tenant.manage`. Não foi introduzido um novo comportamento de MANAGER que alterasse os perfis operacionais atuais.

`PLATFORM_SUPER_ADMIN` é separado de usuários das empresas. Bootstrap explícito por email exclusivo e senha de pelo menos 16 caracteres, sem senha padrão. Nunca promove silenciosamente uma conta de cliente. Após a primeira execução, remova as variáveis de bootstrap do ambiente.

O painel `/plataforma` lista empresas com paginação, status, plano, usuários, chamados e permite bloquear/desbloquear, alterar plano e estender trial. As ações são autorizadas e auditadas. O endpoint possui datas de criação e trial; não há ainda painel completo de consumo de armazenamento, faturamento ou último acesso agregado.

`PlanCatalog` centraliza os entitlements e preserva os recursos atuais de empresas legadas. Os planos comerciais ainda não têm preços ou quotas diferenciadas. O status de assinatura é armazenado no perfil; existe contrato `BillingGateway` para integração futura, sem provedor configurado, cobranças, checkout ou webhook de pagamento ativo. A expiração do trial não gera bloqueio/cobrança automática nesta entrega.

## Arquivos e migrations

- Backend: novo pacote `saas`, `security/Permissions.java`, extensão de `TenantUser`, `SecurityConfig`, `AuthenticationThrottle`, `AuditEvent`, handler de erros, repositório de usuários e WebSocket.
- Frontend: `saas.ts`, extensão de `security.ts`/`server.ts`, novo login, `SaasPages.tsx`, `SaasOnboarding.tsx`, `saas.css`, resolução de workspace e rotas no `main.tsx`. O `App.tsx` recebeu checklist e links de ambientes/sessões sem substituir as telas operacionais.
- Testes: `SaasIntegrationTest.java`, `tests/saas.test.ts`, `scripts/verify-saas.mjs`; os testes antigos permanecem.
- Migration `docs/migrations/002_saas_accounts.sql`: cinco tabelas novas, índices, FKs e expansão de `security_audit.action` para 48 caracteres. As FKs dos vínculos permitem excluir usuários sem histórico e revogar suas sessões, preservando a capacidade anterior.

Aplicar após o esquema existente e `001_security_audit.sql`. Scripts são incrementais, transacionais e reaplicáveis. Não existe uma migration DOWN destrutiva: o rollback de código deve preservar as tabelas novas para recuperação/auditoria. Faça backup antes de aplicar em uma base real. Não troque produção para `ddl-auto=create`.

## Validação e evidências

Baseline anterior às mudanças: 31 testes backend e 10 testes Node passaram. Depois: 44 testes backend e 14 testes Node, incluindo proteção de sessões/CSRF e remoção de tokens das respostas do BFF. Resultado final de build e E2E deve ser consultado nos logs desta execução, sem confundir teste unitário com homologação externa.

O PostgreSQL 18 foi iniciado em um cluster de teste separado na porta 15432. Uma versão anterior da aplicação gerou o esquema legado e duas empresas com usuários de teste. As migrations foram aplicadas e reaplicadas sem perder esses registros. A nova API iniciou com `ddl-auto=validate` nesse banco migrado.

No navegador Edge, foram executados cadastro público, confirmação usando caixa DEV, login de uma e de várias empresas, chamado/comentário, sessões, reset e painel da plataforma. Sete telas foram verificadas em 375, 768, 1366 e 1920px; não houve overflow nem violações Axe na execução registrada. Isso não equivale a auditoria completa com leitor de tela.

Evidências: backend `saas-test.log`, `migration-verification.log`, `target/surefire-reports`; frontend `test-results/saas/report.json` e screenshots. Os testes usam somente dados fictícios e não enviam email externo.

## Pendências reais

- Configurar e homologar SMTP real, política de retenção da caixa DEV e tratamento assíncrono/retry de entrega. A resposta de recuperação é genérica, mas ainda requer avaliação de timing e rate limiting distribuído por conta em produção.
- Homologar TLS/proxy/store de sessões em produção, instaladores desktop, DNS/subdomínios e domínios personalizados.
- Implementar provedor de pagamento, preços, quotas, medição de consumo e regras comerciais antes de vender planos com diferenciação. A infraestrutura entregue não simula compras.
- Completar MFA, administração dinâmica de papéis/permissões, convites entre empresas com senhas diferentes e recuperação legada antes do primeiro login SaaS.
- Completar trilha de auditoria de falhas de login com eventos específicos, painel de logs, retenção e centralização; a trilha atual também contém eventos HTTP genéricos.
- A revisão de todos os endpoints legados, uploads/antivírus, jobs e integrações externas não constitui um pentest completo. Não houve migração de IDs de tickets nem adoção de RLS.
- A auditoria npm anterior mantém dois alertas moderados relacionados a ExcelJS/uuid; resolver preservando exportações. Nenhuma atualização de dependências comerciais foi forçada nesta etapa.

## Referências de produto e segurança

A inspiração foi simplificar entrada, criação de ambiente e primeiros passos, com design WHACRI original: [TomTicket](https://www.tomticket.com/), [login TomTicket](https://console.tomticket.com/login/), [Zendesk trial](https://www.zendesk.com/free-trial/), [Freshdesk trial](https://www.freshworks.com/freshdesk/pricing/free/), [Jira Service Management](https://wac-cdn.atlassian.com/software/jira/service-management/premium) e [Movidesk/Zenvia](https://www.movidesk.com/). Não foram reutilizados logotipos, textos ou código dessas plataformas.

Os controles de recuperação seguem as recomendações de token aleatório, hash e uso único do [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). O desenho de isolamento e os filtros foram orientados por [OWASP Multi Tenant Security](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html) e pela [arquitetura Spring Security](https://docs.spring.io/spring-security/reference/servlet/architecture.html).
