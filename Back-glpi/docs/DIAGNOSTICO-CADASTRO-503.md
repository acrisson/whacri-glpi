# Correção do cadastro — 14/09/2026

## Causa raiz comprovada

A indisponibilidade era gerada no servidor intermediário Node, em `mini-glpi-FontEnd/saas.ts`. O `fetch` para o Spring Boot tinha `AbortSignal.timeout(15000)`. O bloco `catch` convertia qualquer erro — inclusive cancelamento por prazo e resposta inválida — em HTTP 503 com mensagem de falha de conexão.

O backend estava ativo e o PostgreSQL acessível. A transação de cadastro enviava o e-mail SMTP antes de retornar. O Gmail levou mais de 15 segundos, enquanto o navegador já recebia erro. O backend continuava e confirmava a transação. Isso explica as empresas resolutto e negrao existentes no banco apesar da mensagem de erro.

Medições reais nesta instalação:

- Antes: cadastro retornou 503 pelo Node em **15.016 ms**, mas a empresa e o administrador foram gravados depois.
- Reenvio direto pelo backend: **200 em 22.788 ms**.
- Uma captura de threads durante a espera mostrou `SMTPTransport.readServerResponse`, `ehlo`, `AccountMail.send` e `SaasService.deliver`, identificando a comunicação SMTP em andamento.
- Depois: novo cadastro através do frontend HTTPS → Node → Spring → PostgreSQL → Gmail retornou **201 em 23.238 ms**.
- O backend registrou envio SMTP concluído em **22.984 ms** e transação concluída em **23.114 ms**.

Não foi necessário desligar autenticação, CSRF, CORS ou validação TLS. O teste HTTPS local confiou explicitamente no certificado local existente, sem ignorar sua validação.

## Caminho completo

1. `mini-glpi-FontEnd/src/components/SaasPages.tsx`: formulário `AccountForm` e função `saasApi`.
2. `src/utils/secureFetch.ts`: inclui token CSRF e mantém a sessão do navegador.
3. Navegador chama a URL relativa `POST /api/saas/accounts/signup`, no mesmo domínio da página.
4. `server.ts` instala `installSaas` com `SPRING_BOOT_URL`, cujo padrão é `http://127.0.0.1:8080`.
5. `saas.ts` encaminha para `POST /public/saas/accounts/signup` no backend.
6. `SaasController` valida a entrada e chama `SaasService`, transacional.
7. Repositórios persistem `saas_account`, `omni_empresas`, `usuario`, `saas_tenant_profile`, `saas_membership` e `saas_action_token`; o primeiro usuário recebe ADMIN.
8. `AccountMail` envia a confirmação por Gmail; a transação é confirmada antes da resposta de sucesso.

Não há Axios, Redis ou fila no caminho de cadastro. O Vite não encaminha esse endpoint: a rota é do Express. Não foi encontrado `/api/api`, URL undefined ou protocolo incorreto. O erro foi reproduzido em localhost, sem passar pelo Cloudflare. A rota futura do Tunnel deve encaminhar todo `atendimento.whacri.com` à porta3000, conforme o guia do servidor.

## Alterações

- `saas.ts`: prazo de 60 segundos, configurável por `ACCOUNT_REQUEST_TIMEOUT_MS` entre1000 e90000; identifica falhas de conexão503, prazo504, resposta inválida502 e falha interna500. O timeout informa que o cadastro pode ter sido concluído e orienta conferir o e-mail.
- `SaasController.java`: sucesso201, validação antes de exigir SMTP, logs de início/commit/falha com identificador e duração.
- `SaasService.java`: validação do slug e da senha; duplicidade de endereço ou e-mail retorna409. E-mail existente não é tratado como senha inválida401. Mantém transação e rollback.
- `TenantDatabaseProvisioner.java`: endereço de banco já reservado retorna409.
- `GlobalExceptionHandler.java`: conflito de cadastro tem mensagem apropriada, indisponibilidade de banco tem503 seguro e registro técnico sem incluir mensagem interna da conexão.
- `AccountMail.java`: registra duração e resultado do envio, sem destinatário, token ou senha.
- `SaasPages.tsx`: indica que está criando a empresa e enviando a confirmação enquanto aguarda, mantendo prevenção de duplo envio.
- Modelos `.env.example` e `config/server.env.example`: documentam o prazo de60 segundos.

Nenhum dado anterior foi apagado. Os ambientes de diagnóstico foram preservados, conforme a restrição de não apagar registros.

## Validação

**69 testes Java passaram**, com `mvn test package` concluído. Incluem cadastro201, vínculo empresa/usuário, ADMIN, confirmação de e-mail, login, recuperação, duplicidade409, dados inválidos400, falha SMTP com rollback e banco indisponível503 sem detalhes privados.

**23 testes Node passaram**, com `npm run lint`, `npm test` e `npm run build` concluídos. Incluem resposta bem-sucedida após16 segundos (regressão do prazo anterior), backend inacessível503, timeout504, resposta não JSON502, proteção CSRF, isolamento da sessão e sanitização dos erros.

No ambiente real, foram verificados cadastro201, duplicidade de slug409 e duplicidade de e-mail409. A consulta dos registros confirmou usuário ADMIN, vínculo com a empresa e membership existente. O perfil ficou `PENDING_VERIFICATION`, com empresa e usuário inativos até confirmar o e-mail. O Gmail aceitou o envio; a chegada na caixa de entrada e o clique no link real dependem do destinatário e do domínio público. A sequência confirmação/login foi validada nos testes automatizados com remetente simulado.

## Limites e operação

- O envio continua síncrono para preservar o comportamento transacional existente. Uma indisponibilidade real do SMTP ainda pode retornar503 e provocar rollback. Se a operação exceder60 segundos, o gateway retorna504; o aviso não afirma que o cadastro foi desfeito. Uma fila durável seria uma evolução arquitetural separada.
- Esta instalação foi validada com `DATABASE_PER_COMPANY=false`: um PostgreSQL compartilhado com vínculo por empresa. Não houve migração para bancos físicos individuais nesta correção.
- A URL dos links está configurada como `https://atendimento.whacri.com`; a rota pública precisa estar acessível para abrir os links recebidos.
- `false` na coluna `ativa` das empresas existentes significa que aguardam confirmação. Não cadastrar novamente o mesmo slug para ativá-las; usar a confirmação recebida ou o reenvio.
- O endpoint `/health` existente verifica que o processo responde; não é uma verificação completa de SMTP ou banco. A conexão e as constraints do PostgreSQL foram verificadas separadamente durante o diagnóstico.
- Backend e frontend locais foram reiniciados com a correção. No servidor de destino, publicar os artefatos atualizados, manter `ACCOUNT_REQUEST_TIMEOUT_MS=60000` e reiniciar ambos os serviços.
