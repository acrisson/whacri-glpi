# WHACRI Empresas — implantação Omnichannel

## O que já está implementado

- cadastro de empresas e canais;
- credenciais criptografadas com AES-GCM e chave mestra externa;
- webhooks Meta com verificação, assinatura HMAC e deduplicação;
- entrada normalizada de e-mail;
- criação automática do chamado na primeira mensagem;
- mensagens seguintes como histórico do mesmo chamado;
- caixa de entrada unificada para ADMIN e TECNICO;
- resposta pelo WhatsApp Cloud API, Instagram Messaging API, Gmail API, Microsoft Graph ou SMTP;
- URL de webhook individual por integração;
- vínculo entre empresa, contato, conversa, mensagem e chamado.

As autorizações das plataformas não podem ser criadas pelo código: Meta, Google e Microsoft exigem uma conta do proprietário, consentimento OAuth e, em alguns cenários, análise do aplicativo.

## Arquitetura recomendada

```text
WhatsApp / Instagram / Gmail / Microsoft
                    |
                    v
   https://whacri.com/{empresa} (HTTPS)
                    |
                    v
       API Spring Boot + PostgreSQL
                    |
                    v
        Aplicativo WHACRI / Tauri
```

Não publique as portas locais 55123, 8080 ou 5432 na Internet. PostgreSQL nunca deve receber conexão direta dos aplicativos cliente.

Para o modelo atual do instalador, a opção de maior isolamento é uma implantação e um banco por empresa. Use subdomínios como `cliente.app.whacri.com` apontando para a implantação correspondente. Um SaaS com todas as empresas no mesmo banco exige adicionar `empresa_id` também a usuários, equipamentos, centros de custo, chamados, relatórios e workflows; o módulo Omnichannel já possui esse vínculo, mas os módulos antigos ainda não são multi-tenant.

## 1. Corrigir a publicação do portal

O endereço `whacri.com` deve receber somente os arquivos de produção gerados pelo Vite. Nunca publique `/@vite/client`, `/@react-refresh` ou `/src/main.tsx`.

```powershell
cd C:\Users\Acrisson\mini-glpi-FontEnd
npm install
npm run lint
npm run build:web
```

Publique o conteúdo da pasta `dist` em Cloudflare Pages, nginx ou outro servidor estático.

## 2. Publicar cada empresa em um caminho do domínio

O portal e os webhooks usam o mesmo domínio. Exemplos:

```text
https://whacri.com/empresa-exemplo
https://whacri.com/empresa-exemplo/api/omnichannel/webhooks/meta/{token}
```

1. mantenha `whacri.com` apontando para o servidor web do WHACRI ou para um Cloudflare Tunnel;
2. mantenha o proxy da Cloudflare habilitado;
3. configure SSL/TLS como **Full (strict)**;
4. configure o servidor web para entregar o React em `/{empresa}` e encaminhar `/{empresa}/api/omnichannel/webhooks/**` para o Spring Boot;
5. não publique as portas do Spring Boot ou do PostgreSQL diretamente;
6. confirme que `GET https://whacri.com/health` retorna `{"status":"UP"}`.

Se usar Cloudflare Tunnel, publique o servidor Node/Express do WHACRI como origem. Ele preserva a assinatura original da Meta e encaminha somente o caminho de webhook para o Spring Boot.

## 3. Variáveis obrigatórias da API

Gere a chave mestra uma única vez, guarde-a no cofre do servidor e inclua-a no backup seguro. Se ela for perdida, os tokens existentes não poderão ser descriptografados.

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Configure no serviço que executa o Spring Boot:

```properties
SERVER_ADDRESS=127.0.0.1
SERVER_PORT=8080
DB_URL=jdbc:postgresql://127.0.0.1:5432/evehx_db
DB_USERNAME=postgres
DB_PASSWORD=senha-forte
OMNICHANNEL_PUBLIC_BASE_URL=https://whacri.com
OMNICHANNEL_MASTER_KEY=resultado-gerado-acima
CORS_ALLOWED_ORIGINS=https://whacri.com,https://www.whacri.com
JPA_DDL_AUTO=update
```

Em produção, substitua `JPA_DDL_AUTO=update` por migrações Flyway antes de ampliar o volume de clientes.

## 4. WhatsApp Business

O fluxo recomendado agora é o **Meta Embedded Signup**, documentado em [META_EMBEDDED_SIGNUP.md](META_EMBEDDED_SIGNUP.md). Ele elimina o preenchimento manual de token, WABA e Phone Number ID pelos clientes. O cadastro manual abaixo permanece disponível somente para suporte e homologação.

1. crie/configure o aplicativo na Meta for Developers;
2. adicione o produto WhatsApp;
3. obtenha o **Phone Number ID**, access token permanente e **App Secret**;
4. no WHACRI, abra **Central Omnichannel > Empresas e canais > Novo canal**;
5. escolha WhatsApp e salve as credenciais;
6. copie a URL pública de webhook mostrada no cartão;
7. na Meta, informe essa URL, por exemplo `https://whacri.com/empresa-exemplo/api/omnichannel/webhooks/meta/{token}`, como Callback URL;
8. use o final da URL (UUID depois de `/meta/`) também como Verify Token;
9. assine pelo menos o campo `messages`;
10. clique em **Ativar** no WHACRI.

## 5. Instagram profissional

1. use conta Instagram profissional vinculada ao negócio;
2. habilite Instagram Messaging no aplicativo Meta;
3. solicite as permissões necessárias para contas de clientes;
4. informe o Instagram User ID, access token e App Secret no WHACRI;
5. cadastre a URL `https://whacri.com/{empresa}/api/omnichannel/webhooks/meta/{token}` na Meta;
6. assine os eventos de mensagens e ative o canal.

## 6. Gmail, Microsoft e IMAP

O endpoint de entrada de e-mail recebe o formato normalizado abaixo. Um worker público deve ouvir Google Pub/Sub, Microsoft Graph ou a caixa IMAP, obter a mensagem no provedor e enviá-la à URL exibida pelo WHACRI.

```json
{
  "providerMessageId": "id-unico-do-provedor",
  "externalThreadId": "id-da-conversa",
  "from": "cliente@empresa.com",
  "fromName": "Cliente",
  "subject": "Impressora sem conexão",
  "text": "Não consigo imprimir.",
  "timestamp": "2026-08-20T14:30:00"
}
```

- Gmail: configure OAuth, `users.watch` e Google Cloud Pub/Sub. A resposta usa Gmail API.
- Microsoft: configure OAuth, subscription de change notifications e renovação. A resposta usa `sendMail`.
- IMAP: o worker monitora a caixa; a resposta sai pelo SMTP informado no cadastro.

O access token atual precisa ser renovado pelo worker antes de expirar. Não grave refresh tokens no frontend.

## 7. Teste de ponta a ponta

1. entre como ADMIN;
2. cadastre uma empresa;
3. cadastre e ative um canal;
4. envie uma mensagem real para esse canal;
5. confirme a criação de um chamado com a origem correta;
6. abra **Central Omnichannel > Atendimento**;
7. responda e confirme o recebimento no canal original;
8. reenvie o mesmo webhook e confirme que não ocorre duplicação;
9. teste com um usuário TECNICO: ele pode atender, mas não alterar credenciais.

## 8. Diagnóstico

- `401/403` na tela: confirme o perfil ADMIN ou TECNICO e a autenticação do aplicativo.
- webhook Meta `403`: Verify Token incorreto, integração pausada ou assinatura inválida.
- mensagem de saída com status `ERRO`: token expirado, permissão ausente ou destinatário inválido.
- webhook não chega: confira DNS, certificado, Tunnel e logs da Cloudflare.
- e-mail não entra: confira worker, renovação da subscription/watch e o `providerMessageId` único.
- frontend abre código-fonte/Vite: publique novamente somente a pasta `dist`.

## 9. Backup

Inclua no backup: banco PostgreSQL, instaladores publicados, configurações do serviço e a chave `OMNICHANNEL_MASTER_KEY` em cofre separado. Nunca envie a chave mestra junto com um dump de banco para clientes.
