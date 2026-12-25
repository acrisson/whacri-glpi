# WHACRI GLPI

Sistema de gestão de TI inspirado no GLPI: chamados, equipamentos, usuários, notas fiscais, centros de custo e relatórios, com integração de leitura ao OCS Inventory.

O repositório reúne duas partes:

| Pasta | Descrição | Tecnologias |
| --- | --- | --- |
| [`Back-glpi/`](Back-glpi/) | API REST | Java 21, Spring Boot 3.5, PostgreSQL |
| [`mini-glpi-FontEnd/`](mini-glpi-FontEnd/) | Interface web, servidor Node e aplicativo desktop | React 19, Vite, Express, Tauri |

## Requisitos

- Java 21+ e Maven 3.9+
- Node.js 20+ e npm
- PostgreSQL
- MariaDB/MySQL (apenas se a integração com o OCS estiver habilitada)

## Como executar

### 1. Backend

Configure as variáveis de ambiente (veja a lista completa em [`Back-glpi/README.md`](Back-glpi/README.md)):

```powershell
$env:DB_URL="jdbc:postgresql://localhost:5432/evehx-Db"
$env:DB_USERNAME="postgres"
$env:DB_PASSWORD="sua-senha"
$env:CORS_ALLOWED_ORIGINS="http://localhost:3000,http://localhost:5173"
```

Inicie a API:

```powershell
cd Back-glpi
mvn spring-boot:run
```

A API fica disponível em `http://localhost:8080`.

### 2. Frontend

Copie `mini-glpi-FontEnd/.env.example` para `.env`, ajuste os valores e rode:

```powershell
cd mini-glpi-FontEnd
npm ci
npm run dev
```

Acesse `http://127.0.0.1:3000/login`.

## Testes e build

```powershell
# Backend
cd Back-glpi
mvn test
mvn clean package

# Frontend
cd mini-glpi-FontEnd
npm run lint
npm test
npm run build
```

## Aplicativo desktop

O frontend também gera instaladores para Windows com Tauri (`npm run installers`). Veja [`mini-glpi-FontEnd/INSTALADOR_TAURI.md`](mini-glpi-FontEnd/INSTALADOR_TAURI.md).

## Segurança

Nunca grave senhas ou credenciais no repositório. Use variáveis de ambiente ou arquivos `.env` (que não são versionados).
