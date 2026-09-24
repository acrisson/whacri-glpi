# WHACRI SaaS Web

## Direção do produto

O WHACRI passa a operar somente pela web. O instalador Tauri deixa de ser o canal de distribuição principal.

```text
Site institucional: https://whacri.com
Empresa cliente:    https://whacri.com/nome-da-empresa
API interna:        Node/Express -> Spring Boot
Dados:               PostgreSQL central com isolamento por empresa
```

O TomTicket foi consultado apenas como catálogo público de recursos. O WHACRI mantém marca, textos, interface e implementação próprios.

## Isolamento multiempresa aplicado

- o slug da URL identifica a empresa;
- o frontend envia `X-WHACRI-Tenant` em todas as requisições;
- a autenticação combina empresa e e-mail;
- usuários, chamados, equipamentos, centros de custo, notas fiscais, relatórios, workflows e Omnichannel são filtrados pela empresa;
- IDs de outra empresa retornam registro não encontrado;
- o navegador não pode escolher outro endereço de backend;
- novas empresas são criadas somente com uma chave privada de provisionamento.

O slug não é usado sozinho como autorização. O backend valida o tenant durante autenticação e acesso aos registros.

## Banco novo recomendado

Como as tabelas antigas não possuíam `empresa_id`, publique a versão SaaS em um banco PostgreSQL novo. Para migrar dados antigos, crie primeiro uma empresa e execute uma migração controlada atribuindo todos os registros legados a ela.

## Variáveis de produção

```properties
SERVER_ADDRESS=127.0.0.1
SERVER_PORT=8080
DB_URL=jdbc:postgresql://127.0.0.1:5432/whacri_saas
DB_USERNAME=whacri_app
DB_PASSWORD=senha-forte
SAAS_PROVISIONING_KEY=chave-aleatoria-com-32-ou-mais-caracteres
OMNICHANNEL_PUBLIC_BASE_URL=https://whacri.com
OMNICHANNEL_MASTER_KEY=chave-aleatoria-das-integracoes
CORS_ALLOWED_ORIGINS=https://whacri.com,https://www.whacri.com
BOOTSTRAP_ADMIN_ENABLED=false
ALLOW_CUSTOM_BACKEND_URL=false
```

## Criar uma empresa

O provisionamento deve ser executado somente pelo painel interno WHACRI ou por uma chamada administrativa no servidor.

```powershell
$headers = @{
  'Content-Type' = 'application/json'
  'X-WHACRI-Provisioning-Key' = $env:SAAS_PROVISIONING_KEY
}
$body = @{
  empresaNome = 'Empresa Exemplo'
  slug = 'empresa-exemplo'
  administradorNome = 'Administrador'
  administradorEmail = 'admin@empresa.com'
  senha = 'uma-senha-forte'
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri 'http://127.0.0.1:8080/public/saas/empresas' `
  -Headers $headers `
  -Body $body
```

Resultado: `https://whacri.com/empresa-exemplo`.

## Publicação

1. execute `npm run build` no frontend;
2. execute `mvn clean package` no backend;
3. execute o Spring Boot somente na rede privada;
4. execute `node dist/server.cjs` atrás do proxy HTTPS;
5. direcione `whacri.com/{empresa}` para a aplicação React;
6. mantenha a página institucional atual em `/`;
7. configure backup, monitoramento, logs e renovação de certificados.

## Catálogo funcional priorizado

### Já presente ou em implementação

- chamados, comentários e anexos;
- usuários e perfis;
- ativos/equipamentos;
- centros de custo e notas fiscais;
- dashboards e relatórios;
- workflows;
- caixa Omnichannel;
- WhatsApp, Instagram e e-mail;
- API e webhooks.

### Próxima fase do produto

1. SLA por prioridade, cliente e departamento;
2. departamentos, filas e distribuição automática;
3. categorias, tags e campos personalizados;
4. respostas prontas e notas internas;
5. Kanban de atendimento;
6. base de conhecimento pública e interna;
7. portal do solicitante com acompanhamento;
8. pesquisa de satisfação;
9. widget de chat para sites;
10. automações por regras;
11. API tokens por empresa e webhooks de saída;
12. cobrança por plano e quantidade de atendentes.

Esses módulos devem ser desenvolvidos com identidade WHACRI e requisitos próprios, sem copiar código, textos ou layout de concorrentes.
