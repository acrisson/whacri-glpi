# Finalização de produção do WHACRI

## Estado técnico validado

- backend Spring Boot compilado com Java 21;
- testes automatizados do backend aprovados;
- frontend React validado pelo TypeScript;
- build web e servidor Node/Express gerados;
- isolamento entre empresas validado contra divergência entre URL e autenticação;
- credenciais removidas dos arquivos de exemplo;
- telas, PDF e Excel carregados sob demanda para reduzir o tempo inicial;
- webhooks vinculados ao tipo correto de canal e bloqueados para empresas desativadas.

## Gerar os artefatos

Backend:

```powershell
cd C:\Users\Acrisson\evehx-Back
mvn clean package
```

Artefato: `target/mini-glpi-backend-1.0.0.jar`.

Frontend e gateway:

```powershell
cd C:\Users\Acrisson\mini-glpi-FontEnd
npm ci
npm run lint
npm run build
```

Artefatos: `dist/index.html`, `dist/assets/` e `dist/server.cjs`.

## Variáveis obrigatórias

Configure-as no serviço do servidor, nunca no frontend:

```properties
SERVER_ADDRESS=127.0.0.1
SERVER_PORT=8080
DB_URL=jdbc:postgresql://127.0.0.1:5432/whacri_saas
DB_USERNAME=whacri_app
DB_PASSWORD=senha-forte
WORKFLOW_INTERNAL_KEY=chave-com-32-ou-mais-caracteres
SAAS_PROVISIONING_KEY=chave-com-32-ou-mais-caracteres
OMNICHANNEL_PUBLIC_BASE_URL=https://whacri.com
OMNICHANNEL_MASTER_KEY=chave-aleatoria-do-cofre
CORS_ALLOWED_ORIGINS=https://whacri.com,https://www.whacri.com
META_APP_ID=app-id
META_APP_SECRET=app-secret
META_CONFIGURATION_ID=configuration-id
META_GRAPH_VERSION=v24.0
META_SESSION_INFO_VERSION=3
```

## Rotação obrigatória de credenciais

Uma versão anterior do arquivo de exemplo continha credenciais reais. Antes da publicação:

1. redefina o App Secret no painel Meta for Developers;
2. altere as senhas do PostgreSQL e do OCS que tenham sido usadas no projeto;
3. atualize o cofre/variáveis do servidor;
4. reinicie backend e gateway;
5. revogue tokens Meta antigos e conecte o canal novamente.

## Homologação

1. confirme `GET https://whacri.com/health` com HTTP 200;
2. entre em `https://whacri.com/evehx` com um administrador;
3. teste login de outra empresa e confirme isolamento dos registros;
4. conclua a verificação empresarial e a análise do aplicativo na Meta;
5. conecte um número pelo Embedded Signup;
6. envie uma mensagem real e confira a criação do chamado;
7. responda pelo WHACRI e confira o recebimento no WhatsApp;
8. teste usuário técnico e usuário comum;
9. valide backup e restauração do PostgreSQL e da chave mestra.

## Pendências externas

O código não consegue concluir CAPTCHA, aceitar termos empresariais ou aprovar permissões em nome do proprietário. A publicação para clientes depende da verificação empresarial, do cadastro como Tech Provider e da aprovação das permissões do aplicativo pela Meta.
