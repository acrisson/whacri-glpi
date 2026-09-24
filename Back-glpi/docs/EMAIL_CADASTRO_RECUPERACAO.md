# Cadastro e recuperação por e-mail

O WHACRI utiliza um remetente da plataforma para confirmação de novas empresas, reenvio da confirmação e recuperação de senha. Cada empresa não precisa fornecer seu próprio SMTP para esses e-mails. As integrações de atendimento das empresas são independentes.

## Configuração privada do servidor

Preencha `Back-glpi/.env.properties` (ignorado pelo Git) ou as variáveis de ambiente do processo:

```properties
SAAS_MAIL_MODE=smtp
SAAS_PUBLIC_URL=https://endereco-publico-do-sistema
SAAS_MAIL_FROM=remetente-autorizado@seu-dominio
SMTP_HOST=servidor-do-seu-provedor
SMTP_PORT=587
SMTP_USERNAME=usuario-smtp
SMTP_PASSWORD=credencial-smtp-do-provedor
SMTP_AUTH=true
SMTP_STARTTLS=true
SMTP_SSL=false
```

Use o servidor, a porta e a credencial fornecidos pelo provedor; não publique a senha. Para SMTP com TLS implícito na porta 465, use `SMTP_SSL=true` e `SMTP_STARTTLS=false`. Reinicie o backend após configurar. A URL pública deve abrir o sistema no navegador de quem recebe o e-mail.

Uma configuração única atende todas as empresas cadastradas. A configuração real da instalação estava ausente na verificação de 14/09/2026; por isso o envio real ainda depende do remetente, provedor, credencial e URL pública.

## Fluxos

### Configuração com Gmail

Os parâmetros do Gmail já foram preparados no arquivo privado `.env.properties`: `smtp.gmail.com`, porta `587`, autenticação e STARTTLS ativados. Complete os quatro campos:

- `SAAS_MAIL_FROM`: endereço Gmail que enviará as mensagens.
- `SMTP_USERNAME`: o mesmo endereço Gmail completo.
- `SMTP_PASSWORD`: senha de app criada na conta Google, sem os espaços de apresentação. Não use a senha normal da conta nem envie essa credencial no chat.
- `SAAS_PUBLIC_URL`: endereço HTTPS pelo qual os usuários abrem o WHACRI. `https://localhost:3000` só funciona para abrir o link neste computador; para outras pessoas, use o endereço público da instalação.

Para criar a senha de app, ative a verificação em duas etapas e siga as [instruções oficiais do Google](https://support.google.com/mail/answer/185833?hl=pt-BR). Algumas contas não permitem esse recurso; nesse caso, será necessário um método ou provedor autorizado pelo administrador. Os parâmetros SMTP estão na [ajuda oficial do Gmail](https://support.google.com/mail/answer/7104828?hl=pt-BR).

Depois de preencher, reinicie o backend. A aplicação distingue falta de configuração (`ACCOUNT_EMAIL_NOT_CONFIGURED`) de falha na entrega (`ACCOUNT_EMAIL_DELIVERY_FAILED`). Não exibe as respostas internas do provedor ou credenciais no navegador.

- Cadastro: valida o envio antes de provisionar o banco. A confirmação ativa a empresa e seu administrador.
- Usuário cadastrado pelo administrador: pode recuperar a senha mesmo antes do primeiro login. O pedido não cria uma conta nem concede acesso; somente o link recebido permite redefinir a senha daquele usuário.
- Recuperação: links expiram em 20 minutos e só podem ser usados uma vez. Alteração posterior do e-mail ou da senha invalida a recuperação de um usuário sem vínculo SaaS.
- Os tokens são armazenados como hash, não retornados pela API. A resposta de recuperação não informa se o e-mail existe.
- No modo de bancos individuais, a recuperação procura os vínculos nos bancos cadastrados e resolve o token no banco de origem. As mensagens identificam o ambiente.
- Falhas SMTP retornam erro controlado, sem expor credenciais. O cadastro transacional é revertido; um provisionamento vazio marcado como falho pode ser tentado novamente.

## Validação

Executar `mvn test package`. Os testes usam um remetente simulado; não comprovam entrega em caixa postal real. Após configurar o provedor, verificar cadastro, confirmação, recuperação, login com a nova senha e rejeição de link reutilizado com uma conta de teste autorizada.

O modo `file` exige perfil `dev` e URL local. Ele grava mensagens somente na pasta privada de desenvolvimento e não envia e-mails pela internet.

Tempos limite SMTP seguem a [documentação do Spring Boot](https://docs.spring.io/spring-boot/3.5/reference/io/email.html).
