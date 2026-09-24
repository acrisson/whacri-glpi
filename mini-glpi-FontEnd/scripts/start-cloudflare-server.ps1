$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $projectDirectory
$configFile = Join-Path $projectDirectory '.env.server'
if (-not (Test-Path -LiteralPath $configFile)) { throw 'Copie config/server.env.example para .env.server e preencha as credenciais conforme o guia.' }
if (-not (Test-Path -LiteralPath (Join-Path $projectDirectory 'dist/server.cjs'))) { throw 'Execute npm ci e npm run build antes de iniciar.' }
$env:DOTENV_CONFIG_PATH = $configFile
$env:NODE_ENV = 'production'
& node dist/server.cjs
exit $LASTEXITCODE
