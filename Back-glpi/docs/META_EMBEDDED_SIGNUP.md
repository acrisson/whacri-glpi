# Meta Embedded Signup na WHACRI

## Resultado implementado

O administrador da empresa acessa **Central Omnichannel > Canais da empresa**, escolhe um PIN de seis números e clica em **Continuar com a Meta**.

O fluxo executa as seguintes etapas:

1. carrega o SDK JavaScript oficial da Meta;
2. abre o WhatsApp Embedded Signup usando `META_CONFIGURATION_ID`;
3. recebe apenas um código OAuth temporário no navegador;
4. envia o código, WABA ID e Phone Number ID ao backend autenticado;
5. o backend troca o código pelo token sem expor `META_APP_SECRET`;
6. confirma na Graph API que o número pertence ao WABA autorizado;
7. registra o número e ativa a verificação em duas etapas com o PIN;
8. cria ou atualiza o canal da empresa e criptografa token, App Secret e PIN;
9. inscreve o aplicativo no WABA com uma URL de webhook exclusiva da empresa;
10. ativa o canal somente quando a Meta concluir todas as etapas.

O endpoint alternativo informado à Meta segue este formato:

```text
https://whacri.com/{empresa}/api/omnichannel/webhooks/meta/{token-individual}
```

## Requisitos externos da Meta

O código está pronto, mas a Meta só libera o popup quando o aplicativo estiver configurado no painel dela.

1. crie ou selecione um aplicativo Business em <https://developers.facebook.com/apps/>;
2. transforme/cadastre a empresa como **Tech Provider** quando for conectar contas de clientes;
3. adicione o produto WhatsApp;
4. configure **Facebook Login for Business** com a variação WhatsApp Embedded Signup;
5. copie o **Configuration ID** gerado;
6. configure `whacri.com` em App Domains e os endereços HTTPS exigidos pela Meta;
7. configure política de privacidade, termos e exclusão de dados;
8. adicione o produto Webhooks ao aplicativo;
9. solicite App Review e acesso avançado a `business_management`, `whatsapp_business_management` e `whatsapp_business_messaging` antes de liberar para clientes externos;
10. enquanto o aplicativo estiver em desenvolvimento, teste somente com administradores, desenvolvedores ou testadores cadastrados no aplicativo Meta.

Referência oficial: <https://www.postman.com/meta/whatsapp-business-platform/documentation/du6gzjv/embedded-signup>

## Variáveis do backend

Configure somente no serviço Spring Boot. Nunca coloque `META_APP_SECRET` no React, Vite, HTML ou servidor Node público.

```properties
OMNICHANNEL_PUBLIC_BASE_URL=https://whacri.com
OMNICHANNEL_MASTER_KEY=chave-aleatoria-com-pelo-menos-24-caracteres
META_APP_ID=app-id-da-meta
META_APP_SECRET=app-secret-da-meta
META_CONFIGURATION_ID=configuration-id-do-facebook-login-for-business
META_GRAPH_VERSION=v24.0
META_SESSION_INFO_VERSION=3
META_SOLUTION_ID=
```

`META_SOLUTION_ID` é opcional e deve ser preenchido somente quando a configuração da parceria Meta exigir um Solution ID.

`META_SESSION_INFO_VERSION` acompanha a versão da configuração criada no painel da Meta. Mantenha `3` para a configuração atual. Ao migrar a configuração para o Embedded Signup v4, troque para `4` no ambiente e faça uma homologação completa antes de liberar aos clientes.

Depois de alterar as variáveis, reinicie o backend. A tela habilita automaticamente o botão quando `META_APP_ID`, `META_APP_SECRET` e `META_CONFIGURATION_ID` estiverem presentes.

## Segurança aplicada

- o App Secret nunca é retornado pelo endpoint de configuração;
- o código OAuth não é escrito em logs nem salvo no banco;
- o backend valida WABA ID e Phone Number ID como identificadores numéricos;
- o número é conferido pela Graph API antes de ser associado à empresa;
- token, App Secret e PIN ficam criptografados por AES-GCM;
- somente usuário ADMIN pode iniciar ou concluir o onboarding;
- a integração é vinculada ao tenant autenticado, sem aceitar `empresaId` do navegador;
- o webhook aceita a verificação enquanto o canal está em rascunho, mas recebe mensagens somente depois da ativação;
- cada WABA recebe seu próprio `override_callback_uri` e Verify Token.

## Teste de homologação

1. publique frontend e backend em `https://whacri.com`;
2. confirme que `OMNICHANNEL_PUBLIC_BASE_URL` usa HTTPS;
3. entre em `https://whacri.com/evehx` como ADMIN;
4. abra **Central Omnichannel > Canais da empresa**;
5. informe um PIN novo de seis números e anote-o em local seguro;
6. clique em **Continuar com a Meta**;
7. selecione/crie o portfólio empresarial, WABA e número no popup;
8. confirme que o canal aparece como `ATIVA` e com onboarding `META_EMBEDDED_SIGNUP`;
9. envie uma mensagem real para o número;
10. confirme que a conversa e o chamado aparecem na aba Atendimento;
11. responda pela WHACRI e confirme o recebimento no WhatsApp.

## Diagnóstico

- **Botão desabilitado:** faltam variáveis `META_*` no backend ou ele não foi reiniciado.
- **Popup não abre:** bloqueador de popups, domínio não autorizado ou Configuration ID incorreto.
- **Aplicativo indisponível:** usuário não possui papel no aplicativo em desenvolvimento, ou o app ainda não passou pela revisão.
- **Código sem WABA/número:** configuração do Facebook Login for Business não usa a variação correta de Embedded Signup.
- **HTTP 400 após autorizar:** número não pertence ao WABA, PIN inválido ou credencial sem permissão.
- **Canal fica ERRO:** consulte `ultimoErro`; a Meta recusou o registro do número ou a inscrição do webhook.
- **Webhook não é validado:** `whacri.com/{empresa}/api/omnichannel/webhooks/...` não está chegando ao servidor Node/Express por HTTPS.

O fluxo de crédito da Meta não é ativado automaticamente. Caso a WHACRI opte futuramente por faturar as conversas dos clientes usando sua própria linha de crédito, será necessário implementar e contratar esse modelo separadamente. No modelo atual, cada empresa usa a cobrança da própria conta Meta.
