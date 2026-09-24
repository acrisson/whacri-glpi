# Bancos por empresa: implantação e migração

## Decisão de arquitetura

Para este produto B2B, usar um banco PostgreSQL e um usuário SQL por empresa. O banco central guarda o catálogo de ambientes e a administração da plataforma. Os dados operacionais e as contas de cada ambiente ficam no banco da empresa. O cadastro cria banco, usuário, esquema e administrador automaticamente antes de publicar o ambiente como READY.

Um banco separado permite separar permissões, exportação e manutenção por cliente. Bancos no mesmo servidor ainda disputam CPU, memória, disco e disponibilidade. Clientes com carga alta ou exigência contratual de isolamento de infraestrutura devem ter instância/cluster dedicado. O código atual provisiona todos no mesmo servidor PostgreSQL: múltiplos clusters exigem estender o catálogo com destino e credenciais de conexão por cluster.

Comparação:

| Modelo | Vantagem | Custo/limitação |
| --- | --- | --- |
| Tabelas compartilhadas | Menor custo operacional | Depende do filtro por empresa em cada consulta; restauração individual mais complexa |
| Schema por empresa | Separação de objetos | Conexão, recursos e manutenção continuam compartilhados |
| Banco por empresa | Credenciais e dados separados; exportação individual | Migrações e conexões precisam ser gerenciadas por banco |
| Cluster por empresa | Isolamento de infraestrutura e capacidade | Maior custo; exige orquestração adicional |

Referências: [modelos de tenancy da Microsoft](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/considerations/tenancy-models), [CREATE DATABASE do PostgreSQL](https://www.postgresql.org/docs/16/sql-createdatabase.html).

## O que foi implementado e verificado

- Catálogo de empresas com bancos e usuários individuais.
- Senhas do catálogo protegidas com AES-256-GCM, vinculadas ao identificador da empresa. Uma credencial copiada para outra empresa não pode ser decifrada.
- Chave `TENANT_DATABASE_ENCRYPTION_KEY` fora do PostgreSQL; cópia e backup seguros dessa chave são obrigatórios para recuperação.
- Roles das empresas sem SUPERUSER, CREATEDB ou CREATEROLE. CONNECT público revogado nos bancos criados.
- Consulta de disponibilidade por chave no catálogo, sem carregar toda a lista de empresas.
- Limite de conexões por empresa (`TENANT_DATABASE_POOL_SIZE`, padrão 4), mínimo ocioso zero.
- Inicialização de bancos existentes valida o esquema (`TENANT_SCHEMA_MODE=validate`). Bancos novos recebem o esquema durante o provisionamento.
- A interface só afirma isolamento confirmado quando a verificação retorna `isolated=true`.
- Migração em cópias, backup do banco original, conferência de conteúdo, validação de permissões e ativação com bloqueio contra cópia desatualizada.

## Migrar os dados existentes no VS Code

Foi preparada e verificada uma cópia local em `.private/database-migration-20260917192305/`, com cinco empresas e 160 verificações de conteúdo e permissões. Ela não foi ativada porque a origem está em uso. Pode ficar desatualizada enquanto a aplicação recebe gravações; nesse caso, prepare outra cópia conforme os passos abaixo.

Execute na pasta `Back-glpi`. Node e as dependências de `mini-glpi-FontEnd` devem estar instalados. As ferramentas `pg_dump` e `psql` precisam estar em `PG_BIN` (padrão local: `C:/Program Files/PostgreSQL/18/bin`). A conta que prepara a migração precisa criar bancos e roles e ler o banco de origem.

1. Pare o backend e o frontend nos seus terminais. Feche as conexões do editor SQL com o banco de origem. Mantenha a aplicação parada até concluir a troca.
2. Faça a preparação:

```powershell
node scripts/database-migrate.mjs --prepare
```

3. Copie a pasta de relatório informada pelo comando para os próximos comandos. Exemplo (troque DATA pela pasta gerada):

```powershell
node scripts/database-verify.mjs .private/database-migration-DATA
node scripts/database-activate.mjs .private/database-migration-DATA
```

4. Compile o backend atualizado e execute você mesmo:

```powershell
mvn package -DskipTests
java -jar target/mini-glpi-backend-1.0.0.jar
```

5. Inicie o frontend normalmente em outro terminal e entre novamente. Para contas pendentes, solicite outro e-mail de confirmação: a migração invalida sessões e links antigos, preservando senhas e estado de ativação.

Não basta adicionar `DATABASE_PER_COMPANY=true` ao banco compartilhado. O catálogo precisa conter as empresas migradas e o `DB_URL` precisa apontar para o novo banco central. O ativador faz essa troca e preserva as configurações atuais de porta e e-mail. Ele não inicia nenhum servidor.

Se a origem mudou depois da preparação, o ativador recusa a troca. Gere outra preparação com a aplicação parada. O script mantém a origem intacta; cópias antigas não são apagadas automaticamente. Não restaure uma configuração antiga depois de receber novas gravações nos destinos sem reconciliar os dados.

## Nova instalação

Use banco central vazio e configure, além das credenciais do banco e e-mail:

```properties
DATABASE_PER_COMPANY=true
TENANT_DATABASE_ENCRYPTION_KEY=CHAVE_BASE64_DE_32_BYTES
TENANT_DATABASE_POOL_SIZE=4
TENANT_SCHEMA_MODE=validate
```

O comando de migração gera uma chave quando necessário e a grava somente no arquivo privado de configuração preparado. Para instalação nova, gere a chave com um gerenciador de segredos. Não troque a chave sem recriptografar o catálogo. Catálogos antigos em texto simples não são aceitos por esta versão; precisam ser migrados explicitamente.

## Antes de produção empresarial

Esta entrega implementa e testa separação de dados no PostgreSQL; não configura automaticamente a infraestrutura de produção.

- Separe o provisionador privilegiado do processo web. O código atual cria roles/bancos usando a conexão central; em produção use um worker de provisionamento com credenciais próprias e acesso restrito. Não opere a aplicação web com a conta postgres/superuser.
- Use migrações de esquema versionadas (Flyway/Liquibase ou pipeline equivalente), aplicadas por lotes e validadas em todos os bancos. O provisionamento atual cria o esquema a partir do Hibernate; ainda não há um pipeline completo de migrações versionadas.
- Estabeleça orçamento de conexões: limite por empresa × empresas simultâneas × réplicas da aplicação, somado ao banco central. Avalie PgBouncer e teste transações antes de ativá-lo.
- A descoberta de login geral e tokens sem empresa ainda percorre os bancos. Para centenas/milhares de empresas, substitua por diretório central indexado de identidades e localização de tokens, mantendo validação no banco destino.
- Use TLS com verificação de certificado, rede privada, cofre de segredos, observabilidade e alertas por empresa.
- Configure backups, retenção e testes de restauração. Recuperação por WAL/PITR é normalmente do cluster; restaurar uma única empresa pode exigir recuperar um cluster auxiliar e exportar o banco desejado.
- Teste volume, concorrência, queda de banco, tempo de provisionamento e restauração antes de assumir um SLA. Defina RPO e RTO com os clientes.
- Gerencie cadastros interrompidos: estados FAILED não são servidos como READY; casos com dados exigem inspeção. Automatizar limpeza de roles/bancos órfãos ainda é trabalho operacional pendente.

## Artefatos privados

Cada preparação cria `.private/database-migration-DATA/` com backup, esquema, relatório e configuração. Essa pasta contém dados e segredos: não publique nem adicione ao Git. Preserve o banco de origem e o backup até aceitar a migração e testar restauração.
