# Evehx / Mini GLPI Backend

API Spring Boot para usuários, equipamentos, notas fiscais, centros de custo, chamados, relatórios e integração de leitura com OCS.

## Requisitos

- Java 21 ou mais recente
- Maven 3.9+
- PostgreSQL
- MariaDB/MySQL apenas quando a integração OCS estiver habilitada

## Configuração

As credenciais não devem ser gravadas no repositório. Configure as variáveis no ambiente:

```powershell
$env:DB_URL="jdbc:postgresql://localhost:5432/evehx-Db"
$env:DB_USERNAME="postgres"
$env:DB_PASSWORD="sua-senha"
$env:OCS_DB_URL="jdbc:mariadb://servidor:3306/ocsdb"
$env:OCS_DB_USERNAME="usuario-somente-leitura"
$env:OCS_DB_PASSWORD="sua-senha-ocs"
$env:CORS_ALLOWED_ORIGINS="http://localhost:3000,http://localhost:5173"
```

Para criar o primeiro administrador em uma base vazia:

```powershell
$env:BOOTSTRAP_ADMIN_ENABLED="true"
$env:BOOTSTRAP_ADMIN_EMAIL="admin@empresa.com"
$env:BOOTSTRAP_ADMIN_PASSWORD="uma-senha-forte"
```

Desative `BOOTSTRAP_ADMIN_ENABLED` depois do primeiro início.

## Executar

```powershell
mvn spring-boot:run
```

API padrão: `http://localhost:8080`.

## Verificar

```powershell
mvn test
mvn clean package
```

## Endpoints principais

- `POST /auth/login`
- `/usuarios`
- `/centros-custo`
- `/equipamentos`
- `/notas-fiscais`
- `/chamados`
- `GET /relatorios/dashboard`
- `GET /api/ocs/computadores`
- `/api/omnichannel/empresas`
- `/api/omnichannel/integracoes`
- `/api/omnichannel/conversas`
- `/public/omnichannel/webhooks/{empresa}/meta/{token}`
- `/public/omnichannel/webhooks/{empresa}/email/{token}`

As rotas protegidas usam autenticação HTTP Basic nesta versão. ADMIN gerencia usuários; ADMIN e TECNICO gerenciam equipamentos e OCS; recursos financeiros exigem ADMIN, TECNICO ou FINANCEIRO.

O guia de domínio, canais e ativação está em [docs/OMNICHANNEL_WHACRI.md](docs/OMNICHANNEL_WHACRI.md).

O onboarding profissional do WhatsApp está em [docs/META_EMBEDDED_SIGNUP.md](docs/META_EMBEDDED_SIGNUP.md).

A arquitetura web multiempresa está em [docs/SAAS_WEB_WHACRI.md](docs/SAAS_WEB_WHACRI.md).
