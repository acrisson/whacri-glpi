# Relatório técnico — WHACRI

Data: 07/09/2026. Verificação local no Windows, Java 21, Maven 3.9.16 e Edge headless. As alterações estão no workspace; não houve publicação nem migração de banco de produção.

## Resultado e escopo

Foram implementadas correções de autenticação, proteção contra acesso entre empresas, provisionamento, uploads, dependências e interface. A validação funcional utilizou API em 18080 com H2 em memória e Node em 13000, sem usar os dados do ambiente original. Não se trata de certificação de segurança nem de conclusão de todos os requisitos de produção do pedido: as lacunas estão discriminadas abaixo.

## Segurança e arquitetura

| Problema observado | Correção implementada | Limite da solução |
| --- | --- | --- |
| Credenciais Basic persistidas no navegador | Cookie HttpOnly/SameSite Strict; segredo fica na sessão do servidor, criptografado com AES-GCM | A API ainda utiliza Basic internamente; exige transporte protegido/rede privada |
| Sessões e operações sem proteção CSRF | Token vinculado à sessão, rotação no login, logout no servidor, expiração por inatividade e absoluta | Store PostgreSQL e cookies Secure de produção precisam de homologação |
| Seleção de empresa/caches influenciada pelo cliente | Empresa da sessão prevalece, rejeição de divergências e caches por requisição | Não equivale a isolamento físico de banco |
| IDs de relacionamentos de outra empresa | Validação de entidades relacionadas, bloqueio de IDs em criação e de etapas/transições de outro workflow | Cobertura automatizada não abrange todas as combinações de entidades |
| Acesso amplo a chamados | Usuário comum limitado aos próprios chamados, autor derivado da autenticação, alterações administrativas restritas | Revisão completa de todos os perfis ainda necessária |
| Omnichannel/OCS compartilhados | Tenant obrigatório nas conversas; OCS restrito ao slug configurado | Integrações externas não testadas com credenciais reais |
| Upload sem limites adequados | Limites de tamanho/quantidade, extensão/MIME/assinatura e nome de arquivo; UI de chamados aceita PNG/JPEG | Sem antivírus, quarentena ou CDR |
| Tentativas ilimitadas de autenticação | Limitação de tentativas no Node e na API | Contadores locais, sem coordenação entre réplicas |
| Logs e rastreabilidade insuficientes | IDs de requisição, eventos de auditoria de mutações sem corpo, consulta administrativa paginada | Não é trilha completa de diferenças de campos nem auditoria imutável |
| Deploy ignorava testes | Verificação em CI, deploy manual e execução de testes/build | Pipeline remoto não foi executado nesta máquina |

O navegador conversa com o Node/BFF; este restaura as credenciais internas a partir da sessão e chama a API Java. Em produção as sessões usam PostgreSQL; desenvolvimento usa memória. Não existem senhas ou tokens Basic novos no localStorage. Os WebSockets foram vinculados à empresa autenticada; ainda falta testar revogação imediata de conexões existentes após logout/desativação.

## Multiempresa e banco

O modelo permanece **banco compartilhado com empresa_id**. A API resolve o tenant a partir da autenticação e verifica divergências do cabeçalho. Serviços validam propriedade do registro e relacionamentos. As listagens genéricas foram alteradas para consultas por empresa no banco; algumas consultas legadas ainda filtram resultados após a leitura.

A opção database-per-tenant não foi implementada. Ela exige catálogo de tenants, provisionamento transacional, roteamento/pools de conexões, migração e restauração por empresa e plano de transição dos dados existentes. Não foi feita conversão automática da base. RLS e chaves estrangeiras compostas por empresa também permanecem pendentes.

Scripts entregues:

- `Back-glpi/docs/migrations/001_security_audit.sql`: tabela de auditoria e índices por empresa.
- `mini-glpi-FontEnd/migrations/001_sessions.sql`: tabela de sessões Node.

Não foram aplicados na base do usuário. São scripts incrementais idempotentes, não uma baseline completa de migrations. Arquivos de banco local e artefatos compilados deixaram de ser rastreados no índice Git; os arquivos locais foram preservados. O histórico antigo do Git não foi reescrito e precisa ser avaliado caso tenha contido dados reais.

## Backend e dependências

Spring Boot atualizado para 3.5.16, com versões corrigidas de Log4j 2.25.5, Jackson 2.21.5, Tomcat 10.1.59, MariaDB Connector 3.5.9 e PostgreSQL JDBC 42.7.12. Consulta OSV sobre 75 dependências Maven de runtime: **nenhum alerta retornado** na data da verificação. Isso não elimina vulnerabilidades ainda não catalogadas.

## Frontend, UX e performance

Login redesenhado com estados de carregamento, validação, exibição de senha, ajuda de acesso e link de provisionamento. Fonte Inter variável servida localmente, tokens visuais, foco visível, redução de movimento e componentes compartilhados de feedback/diálogo/erro. Dashboard recebeu ajustes de tipografia, contraste, rótulos acessíveis e marca WHACRI. A métrica que calculava chamados resolvidos foi renomeada para taxa de resolução, sem alegar medir SLA.

Não houve redesign completo de todas as telas. Login e dashboard foram verificados em 320, 375, 768, 1024 e 1440px, sem overflow horizontal. Axe não reportou violações nas duas telas testadas; navegação completa por teclado/leitor de tela e outras páginas ainda requerem avaliação.

Consultas genéricas por empresa evitam carregar registros de outros tenants. Os caches globais de autenticação foram removidos. Não foram feitos benchmark de carga, perfil de consultas nem medição comparativa de latência. O build ainda alerta para bundle ExcelJS maior que 500KB.

## Verificações reproduzíveis

- Backend: `mvn clean verify` e verificação adicional após a proteção de workflows; resultados em `target/surefire-reports` e `verification.log`.
- Frontend: `npm run lint`, `npm test` e `npm run build`; 10 testes de sessão/CSRF/tenant passaram, zero falhas.
- Navegador: `node scripts/verify-browser.mjs` em ambiente isolado com as chaves de teste; 15 verificações passaram. Cadastro de empresa e administrador, login, recarga da sessão, chamado/comentário e logout funcionaram; nenhuma exceção JavaScript capturada.
- Chamado e comentário retornaram HTTP 200; logout foi seguido por recarga que exigiu novo login.
- Testes da API cobrem acesso cruzado por IDs, cabeçalhos, parâmetros, relacionamentos, conversas, OCS e relatórios. Não equivalem a um pentest completo.
- Evidências frontend: `test-results/browser-report.json` e screenshots. Evidência de dependências Java: `target/dependency-audit.json`.

Auditoria npm: **0 críticas, 0 altas, 2 moderadas** (ExcelJS e sua dependência uuid, referentes ao mesmo advisory GHSA-w5hq-g745-h8pq). O reparo automático sugere downgrade incompatível para ExcelJS 3.4.0; não foi aplicado. É necessário validar substituição/atualização com testes de exportação antes de alterar esse componente.

## Pendências de produção

1. Homologar PostgreSQL real, sessões persistentes, TLS/proxy, backup/restauração e esquema completo versionado; a validação de integração atual usa H2.
2. Resolver o alerta ExcelJS/uuid preservando exportações.
3. Completar cobertura por papel e por endpoint, WebSocket/revogação, workflows completos, anexos e integrações de email/Meta/OCS. Comentários de chamados foram testados; entrega externa de mensagens não foi.
4. Completar revisão de tratamento de erros/logs legados e varredura dedicada de segredos/histórico. Os exemplos e testes usam valores fictícios; não houve publicação de credenciais.
5. Definir autenticação interna por tokens/sessões revogáveis, MFA/recuperação por email e limitação distribuída de tentativas.
6. Adicionar scanner de arquivos e armazenamento dedicado com quotas por empresa conforme a operação prevista.
7. Homologar instaladores desktop com as novas exigências de sessão em produção; não foram recompilados/testados.
8. Completar consistência visual e acessibilidade de todas as telas, paginação e testes de carga; preferências locais legadas ainda precisam de escopo por empresa.

## Referências utilizadas

Decisões de defesa em profundidade foram orientadas por [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/), [isolamento multiempresa](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html), [gerenciamento de sessões](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) e [uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html). O store persistente segue a [documentação express-session](https://expressjs.com/en/resources/middleware/session/). Referência de acessibilidade: [WCAG](https://www.w3.org/TR/wcag/). As verificações aqui descritas não constituem conformidade integral com esses padrões.
