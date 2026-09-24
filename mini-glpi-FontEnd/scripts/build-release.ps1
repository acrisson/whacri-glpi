[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

Write-Host '1/3 Validando o codigo...'
Push-Location $projectRoot
try {
  & npm.cmd run lint
  if ($LASTEXITCODE -ne 0) { throw 'A validacao do codigo falhou.' }

  Write-Host '2/3 Gerando o instalador Cliente...'
  & powershell.exe -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-client-installer.ps1')
  if ($LASTEXITCODE -ne 0) { throw 'A compilacao do Cliente falhou.' }

  Write-Host '3/3 Gerando o instalador Servidor com a atualizacao do Cliente...'
  & powershell.exe -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-installer.ps1')
  if ($LASTEXITCODE -ne 0) { throw 'A compilacao do Servidor falhou.' }
} finally {
  Pop-Location
}

Write-Host "Publicacao concluida. Instaladores em $(Join-Path $projectRoot 'release')"

