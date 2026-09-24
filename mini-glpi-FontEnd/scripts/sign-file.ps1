[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Path
)

$ErrorActionPreference = 'Stop'
$thumbprint = ([string]$env:WHACRI_CERT_THUMBPRINT).Replace(' ', '').Trim()
$requireSigning = ([string]$env:WHACRI_REQUIRE_SIGNING).Trim().ToLowerInvariant() -eq 'true'
$timestampUrl = if ($env:WHACRI_TIMESTAMP_URL) { $env:WHACRI_TIMESTAMP_URL } else { 'http://timestamp.digicert.com' }

if (-not $thumbprint) {
  $message = "Arquivo nao assinado: $Path. Defina WHACRI_CERT_THUMBPRINT para a publicacao comercial."
  if ($requireSigning) { throw $message }
  Write-Warning $message
  return
}

$certificate = Get-ChildItem Cert:\CurrentUser\My, Cert:\LocalMachine\My -ErrorAction SilentlyContinue |
  Where-Object Thumbprint -eq $thumbprint |
  Where-Object HasPrivateKey |
  Select-Object -First 1
if (-not $certificate) {
  throw "Certificado de assinatura com chave privada nao encontrado: $thumbprint"
}

$signTool = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin' -Filter signtool.exe -Recurse -ErrorAction SilentlyContinue |
  Where-Object FullName -Like '*\x64\signtool.exe' |
  Sort-Object FullName -Descending |
  Select-Object -First 1
if (-not $signTool) {
  throw 'signtool.exe x64 nao foi encontrado. Instale o Windows SDK pelo Visual Studio Installer.'
}

& $signTool.FullName sign /sha1 $thumbprint /fd SHA256 /tr $timestampUrl /td SHA256 /v $Path
if ($LASTEXITCODE -ne 0) { throw "Falha ao assinar $Path" }
& $signTool.FullName verify /pa /v $Path
if ($LASTEXITCODE -ne 0) { throw "A verificacao da assinatura falhou para $Path" }
