# Tratamento de erros — backend, servidor web e frontend

## Resultado

Foi implantado um contrato de erros compartilhado entre Spring Boot, o servidor Node/Express e React. O usuário recebe uma orientação em português; a equipe de suporte recebe uma referência que permite procurar o diagnóstico nos logs do servidor.

Esta alteração não muda a configuração de bancos por empresa nem executa recuperação ou exclusão de contas. A aplicação deve ser reiniciada pelo responsável no VS Code para carregar o código atualizado.

## 1. Diagnóstico do código anterior

- O Spring já tinha `@RestControllerAdvice`, mas alguns handlers retornavam `exception.getMessage()` diretamente. Exceções técnicas podiam ser confundidas com regras de negócio.
- As mensagens de validação dependiam de mensagens livres das constraints. A resposta não tinha uma referência comum aos logs e à tela.
- Erros emitidos antes dos controllers, por filtros de autenticação e seleção de empresa, usavam outros formatos.
- O Express tinha respostas como `{error}`, `{message}` e texto/HTML. Promises rejeitadas de handlers assíncronos precisavam de encaminhamento explícito no Express 4.
- O frontend repetia a extração de mensagens em várias telas. Alguns caminhos exibiam a mensagem original da exceção, e os erros de campos não tinham apresentação compartilhada.
- Havia indicadores locais de envio, mas faltava um tratamento comum para conexão, sessão, erro de renderização e referência de suporte.

## 2. Arquitetura implementada

```text
Spring: serviço/controller -> GlobalExceptionHandler -> ApiError
        filtros/segurança -> ApiErrorFilter ----------> ApiError
                                       |
Node: X-Request-Id -> proxy -> contrato normalizado -> navegador
                      |                     |
                logs técnicos        secureFetch/apiRequest
                                            |
                               ApiFeedback + erros nos campos

Falha inesperada no React -> ErrorBoundary/eventos globais
                         -> /api/client-errors -> log client_error
```

`code` identifica a categoria interna. `supportId` identifica a ocorrência, como `ERRO-<UUID>`. Somente a referência de suporte aparece na interface; nomes internos de exceções e categorias não precisam ser interpretados pelo usuário.

O Node cria `X-Request-Id` e encaminha esse identificador nas chamadas principais ao Java. Chamadas diretas ao Java também recebem uma referência. As respostas incluem os cabeçalhos `X-Request-Id` e `X-Support-Id`.

## 3. Contrato JSON

```json
{
  "success": false,
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Confira os campos destacados para continuar.",
  "details": [
    {"field": "email", "message": "Informe um endereço de e-mail válido."}
  ],
  "timestamp": "2026-09-17T16:00:00Z",
  "requestId": "00000000-0000-4000-8000-000000000001",
  "supportId": "ERRO-00000000-0000-4000-8000-000000000001",
  "error": "Confira os campos destacados para continuar.",
  "fields": {"email": "Informe um endereço de e-mail válido."}
}
```

`error` e `fields` são aliases mantidos para os consumidores existentes. O contrato não inclui stack trace, corpo original da requisição, valor rejeitado, SQL ou caminho da requisição.

| Situação | HTTP | Tratamento |
|---|---:|---|
| Validação, JSON inválido, parâmetro inválido | 400 | Orientação; detalhes por campo quando disponíveis |
| Regra de negócio deliberada | 400 | `BUSINESS_RULE`, mensagem escrita para o usuário |
| Credenciais inválidas ou sessão encerrada | 401 | Conferir acesso ou entrar novamente |
| Falta de permissão | 403 | Orientação para procurar o administrador |
| Registro ou rota ausente | 404 | Conferir dados e atualizar a página |
| Método ou formato não aceito | 405/406/415 | Atualizar ou conferir o formato enviado |
| Cadastro em conflito ou atualização concorrente | 409 | Conferir dados ou recarregar o registro |
| Arquivo/corpo grande demais | 413 | Reduzir o conteúdo |
| Muitas tentativas | 429 | Aguardar antes de tentar novamente |
| Banco/serviço temporariamente indisponível | 503 | Tentar mais tarde |
| Tempo esgotado | 504 | Conferir se a ação foi concluída antes de repetir |
| Falha inesperada | 500/502 | Mensagem genérica e referência de suporte |

Falhas de conexão do navegador têm mensagem própria. Não se presume que uma operação com tempo esgotado tenha falhado: ela pode ter sido concluída no servidor. Não foram adicionadas repetições automáticas de cadastros ou outras mutações.

## 4. Arquivos e motivos

### Backend Java — caminhos relativos a `Back-glpi`

| Arquivos | Alteração |
|---|---|
| `src/main/java/com/acrisson/miniglpi/exception/ApiError.java` | Contrato uniforme e aliases de compatibilidade |
| `exception/ApiErrors.java` | Catálogo de mensagens, categorias e referências |
| `exception/GlobalExceptionHandler.java` | Tratamento global, validação, classificação e log da exceção |
| `exception/ApiErrorFilter.java` | Normalização dos erros de filtros/segurança; respostas bem-sucedidas continuam sendo transmitidas normalmente |
| `exception/BusinessException.java` | Separação entre mensagens deliberadas para o usuário e mensagens técnicas |
| `service/UsuarioService.java`, `ChamadoService.java`, `WorkflowService.java`, `OmnichannelService.java`, `OmnichannelIntegrationService.java`, `saas/SaasService.java` | Classificação das regras existentes; associação de algumas validações aos respectivos campos |
| `tenant/DatabaseRoutingFilter.java` | Log da falha técnica de seleção de banco com referência de suporte |
| `src/main/resources/application.properties` | Desativação de mensagens, exceções e stack traces na resposta padrão do Spring |
| `src/test/java/com/acrisson/miniglpi/exception/ApiErrorContractTest.java` | Contrato, categorias, ausência de vazamento, filtros, transmissão de sucesso e correspondência entre referência e log |

Nos caminhos abreviados acima, `exception/`, `service/`, `saas/` e `tenant/` estão sob `src/main/java/com/acrisson/miniglpi/`.

### Servidor web e React — caminhos relativos a `mini-glpi-FontEnd`

| Arquivos | Alteração |
|---|---|
| `httpErrors.ts` | Contrato central do Express, tratamento de Promises rejeitadas e erros de leitura do corpo |
| `security.ts` | Contrato antes da segurança; compartilhamento da referência; recebimento de diagnóstico após expiração da sessão |
| `server.ts`, `saas.ts` | Referência nos proxies/logs, API inexistente retorna JSON, endpoint de diagnóstico do navegador |
| `src/utils/apiErrors.ts` | Catálogo, normalização, `ApiFailure`, `UserFacingError`, mensagens seguras e cliente `apiRequest` |
| `src/utils/secureFetch.ts` | Compatibilidade com chamadas existentes, conexão, CSRF, sessão, feedback e bloqueio de envio de formulário |
| `src/utils/formErrors.ts` | Erros junto aos campos, foco, atributos de acessibilidade e restauração dos botões |
| `src/utils/reference.ts` | Referências também em páginas HTTP de rede local |
| `src/utils/clientErrors.ts` | Registro de falhas inesperadas do navegador no servidor |
| `src/components/ApiFeedback.tsx` | Componentes reutilizáveis de processamento, sucesso, aviso, erro e referência de suporte |
| `src/components/ui.tsx`, `src/main.tsx` | Botão com estado ocupado, feedback seguro, ErrorBoundary e instalação dos tratamentos globais |
| `src/App.tsx`, `src/utils/pdfDownload.ts` | Mensagens seguras, diagnósticos e validações locais deliberadas |
| `src/components/Login.tsx`, `SaasPages.tsx`, `Provisionamento.tsx`, `CompanyBrand.tsx` | Tratamento de acesso/cadastro e mensagens locais |
| `src/components/Usuarios.tsx`, `Equipamentos.tsx`, `CentrosCusto.tsx`, `Chamados.tsx`, `Workflows.tsx` | Mensagens padronizadas e identificação dos campos dos formulários |
| `src/components/Dashboard.tsx`, `TechnicianWorkflowDashboard.tsx`, `TicketAssignment.tsx`, `Omnichannel.tsx`, `MetaEmbeddedSignup.tsx` | Tratamento das falhas das respectivas operações |
| `tests/errorContract.test.ts`, `tests/saas.test.ts`, `tests/browser-errors.mjs`, `package.json` | Testes do contrato, compatibilidade e cenários de navegador; comando para execução |

## 5. Como adicionar novos fluxos

- Java: use `BusinessException("campo", "Orientação para o usuário.")` somente para uma regra deliberada. Nunca passe `exception.getMessage()` para esse tipo.
- React: use `apiRequest` e `userMessage` para novas chamadas. `secureFetch` preserva `response.ok` para os fluxos antigos e não interfere nas decisões existentes de fallback.
- Para validação local deliberada, use `UserFacingError`. Erros inesperados devem permanecer exceções comuns e passar pelo diagnóstico central.
- Dê aos campos `name` correspondente ao DTO. Detalhes sem campo correspondente continuam visíveis no aviso geral.
- Use `busy`/`disabled` nos botões que executam ações fora de formulários. Os formulários com requisições de alteração recebem bloqueio comum de submit; controles existentes também conservam seus próprios estados de envio.
- Novos endpoints devem devolver códigos HTTP de erro, em vez de esconder falhas dentro de uma resposta HTTP 200.

## 6. Suporte e logs

Peça a referência completa mostrada na tela. Procure o mesmo valor nos logs do Java e do Node, por exemplo:

```powershell
rg --fixed-strings "ERRO-00000000-0000-4000-8000-000000000001" .\logs
```

O diretório acima é um exemplo: use a pasta em que a instalação coleta os logs. Os eventos `request_failed`, `request_rejected`, `account_request_failed` e `client_error` incluem a referência. O Node registra também `upstreamRequestId` quando recebe uma referência do serviço Java. Exceções do servidor ficam nos logs do servidor, com a causa técnica.

O diagnóstico de navegador envia nome da falha e frames da pilha, sem copiar a mensagem original, dados de formulário ou armazenamento do navegador. Queries e fragmentos de URLs são removidos. O endpoint tem limite de requisições e continua sujeito à proteção CSRF. A fila local é limitada e fica apenas em memória.

## 7. Verificação e limites

- Java: `mvn -B package`; 81 testes contabilizados, 80 executados sem falhas e 1 teste opcional de PostgreSQL ignorado por ausência das variáveis de teste. JAR gerado com sucesso.
- Frontend/Node: checagem TypeScript aprovada; 29 testes aprovados em `npm test`; cenários de navegador aprovados em `npm run test:errors:browser`; `npm run build` concluído. O build mantém um aviso de tamanho do pacote de planilhas (`exceljs`), sem impedir a geração.
- Contratos: validação, autenticação, autorização, inexistência, conflito, banco indisponível, exceção inesperada, JSON inválido, payload grande, falha assíncrona e resposta HTML de erro.
- Navegador: erro junto ao campo, foco, envio bloqueado, prevenção de submit duplicado, restauração após falha, conexão, sessão expirada e ErrorBoundary com a mesma referência enviada ao diagnóstico.
- Os testes usam mensagens técnicas e segredos fictícios e verificam que não aparecem nas respostas/telas testadas. Há teste que verifica a referência e a exceção técnica correspondente no log Java.

Isso confirma os cenários exercitados; não constitui uma garantia de ausência de qualquer defeito em todas as combinações da aplicação. Os testes de navegador usam um cenário isolado com APIs simuladas, sem alterar cadastros reais. Fluxos completos de integrações externas não foram executados.

Se a rede estiver indisponível, o navegador tenta enviar os diagnósticos pendentes quando a conexão retorna. Fechar a página antes disso perde a fila; não existe confirmação de gravação no servidor durante uma falha de conexão. Erros HTTP do servidor já possuem sua referência registrada independentemente dessa fila.

WebSockets usam um protocolo próprio e não são reescritos pelo filtro HTTP Java. Uma transmissão de arquivo já iniciada também não pode ser substituída retroativamente por JSON; interrupções são registradas. A aplicação de uso diário não foi iniciada nem reiniciada por esta entrega.
