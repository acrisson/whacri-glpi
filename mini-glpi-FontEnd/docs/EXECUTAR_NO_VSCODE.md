# Executar o WHACRI pelo VS Code

O VS Code abre o código; a aplicação abre no navegador. São necessários dois processos: a API Java e o servidor Node que entrega a interface. Use o mesmo endereço (localhost ou 127.0.0.1) durante toda a sessão.

## 1. Preparar a máquina

Instale Git, Node.js LTS compatível com o package.json, Java 21, Maven 3.9+ e PostgreSQL. Copie ou clone os dois repositórios em uma pasta comum, por exemplo `D:\WHACRI-GLPI`. Não copie `node_modules`, `target`, `.env`, bancos locais ou credenciais de outra máquina.

No VS Code, use **Arquivo → Abrir Pasta** e escolha a pasta comum. Abra **Terminal → Novo Terminal**. Confira `node --version`, `npm --version`, `java -version` e `mvn -version`.

## 2. Configurar a API

Crie um banco PostgreSQL vazio e um usuário próprio para a aplicação. Na pasta `Back-glpi`, copie `.env.properties.example` para `.env.properties` somente se este último ainda não existir. Configure:

- `DB_URL=jdbc:postgresql://127.0.0.1:5432/evehx_db`
- `DB_USERNAME` e `DB_PASSWORD` com as credenciais do banco local.
- `SAAS_PROVISIONING_KEY` com uma chave aleatória de pelo menos 32 caracteres, exclusiva desta instalação.
- `CORS_ALLOWED_ORIGINS=http://127.0.0.1:3000`
- `WORKFLOW_INTERNAL_KEY` com outra chave aleatória, caso utilize a integração interna de workflows.

Não mantenha os valores de exemplo para serviços opcionais. Remova configurações OCS/Meta/SMTP não utilizadas. Não publique `.env.properties` no Git. O primeiro administrador é criado pelo painel de empresas; deixe o bootstrap legado desativado.

No primeiro terminal:

```powershell
cd D:\WHACRI-GLPI\Back-glpi
mvn clean verify
mvn spring-boot:run
```

A API utiliza a porta 8080. Em desenvolvimento o esquema é atualizado pelo Hibernate; para uma base existente, faça backup e revise as alterações antes de iniciar. Não use criação ou recriação automática de esquema em produção.

### Maven não reconhecido nesta máquina

Esta pasta de trabalho também contém Maven em `.tools`. Se `mvn` não for reconhecido, execute no terminal da pasta `Back-glpi`:

```powershell
$env:JAVA_HOME='C:\Program Files\Java\jdk-26.0.2.1'
& '..\.tools\apache-maven-3.9.16\bin\mvn.cmd' spring-boot:run
```

Esse caminho de Java corresponde à instalação encontrada nesta máquina; ajuste-o se trocar o JDK. Os testes passaram com esse JDK, mas ele ainda emite avisos de compatibilidade do Lombok e do agente de testes Mockito. Esses avisos não são falhas da aplicação.

## 3. Configurar a interface

Abra outro terminal. Na pasta `mini-glpi-FontEnd`, copie `.env.example` para `.env` somente se ainda não existir. Para execução local:

```dotenv
PORT=3000
HOST=127.0.0.1
SPRING_BOOT_URL=http://127.0.0.1:8080
LOCAL_HTTPS_ENABLED=false
WORKFLOW_BACKEND_ENABLED=true
```

Se configurou `WORKFLOW_INTERNAL_KEY` na API, utilize o mesmo valor aqui. Deixe `SESSION_SECRET`, `SESSION_ENCRYPTION_KEY` e `SESSION_DB_URL` vazios no desenvolvimento local: a sessão fica em memória e termina ao reiniciar o Node. Não configure `NODE_ENV=production` nesse modo.

```powershell
cd D:\WHACRI-GLPI\mini-glpi-FontEnd
npm ci
npm run dev
```

## 4. Criar a primeira empresa

Abra `http://127.0.0.1:3000/dev/empresas`. Informe a chave `SAAS_PROVISIONING_KEY` da API, nome da empresa, identificador (por exemplo `evehx`) e dados do administrador. Use senha de pelo menos 8 caracteres; o limite é 72 bytes em UTF-8.

Depois do cadastro, abra `http://127.0.0.1:3000/evehx` e entre com os dados criados. O identificador deve coincidir exatamente com o cadastrado, sem ponto final. A chave de provisionamento autoriza criar empresas; ela não é a senha do administrador.

## 5. Diagnóstico dos erros apresentados

| Erro | Verificação |
| --- | --- |
| Endereço da empresa inválido | Remova ponto final e caracteres inválidos do identificador na URL. |
| Empresa não encontrada | Cadastre a empresa no painel e confirme que o Node está conectado ao banco/API esperados. |
| Cadastro retorna 401 | Confira a chave de provisionamento e reinicie API e Node após alterações de código/configuração. Não é necessário entrar como usuário antes de provisionar. |
| Atualize a página e tente novamente | Recarregue para renovar o token CSRF; mantenha o mesmo hostname. |
| Login não permanece conectado em HTTP local | Confirme `LOCAL_HTTPS_ENABLED=false` e execução em desenvolvimento. |
| Porta em uso | Pare a execução antiga com Ctrl+C no terminal correspondente antes de iniciar outra. |

Para encerrar, pressione Ctrl+C nos dois terminais.

## Produção e acesso de outras máquinas

Não exponha o servidor de desenvolvimento. Gere `npm run build` e use `npm start` com `NODE_ENV=production`, HTTPS e proxy reverso. Configure `APP_PUBLIC_URL`, proxy confiável explícito em `TRUST_PROXY`, `SESSION_SECRET` aleatório com pelo menos 32 caracteres e `SESSION_ENCRYPTION_KEY` de 32 bytes codificada em Base64. Guarde as duas chaves separadamente em um gerenciador de segredos.

Configure `SESSION_DB_URL` para um PostgreSQL de sessões e aplique `migrations/001_sessions.sql` nesse banco antes de iniciar. Aplique `Back-glpi/docs/migrations/001_security_audit.sql` no banco principal, após revisão e backup. Esse script incremental não cria o esquema completo de uma instalação nova. Use esquema completo versionado e `JPA_DDL_AUTO=validate` em produção.

O navegador deve acessar apenas o endereço HTTPS do Node/proxy; a API Java e os bancos devem ficar na rede privada. Para acesso em rede, configure DNS, certificado e endereço de escuta do Node de acordo com essa implantação. As validações desta entrega foram locais: consulte as pendências do relatório antes de publicar para clientes.
