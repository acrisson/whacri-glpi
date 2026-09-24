$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $projectDirectory
if (-not (Test-Path -LiteralPath '.env.properties')) { throw 'Configure .env.properties antes de iniciar o backend.' }
$jarFile = Join-Path $projectDirectory 'target/mini-glpi-backend-1.0.0.jar'
if (-not (Test-Path -LiteralPath $jarFile)) { throw 'Compile o backend com Maven antes de iniciar.' }
& java -jar $jarFile
exit $LASTEXITCODE
