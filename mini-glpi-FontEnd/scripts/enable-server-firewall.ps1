[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ruleName = 'WHACRI Servidor - Rede Local'
$port = 55123

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Abra o PowerShell como Administrador e execute este script novamente.'
}

$existingRule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existingRule) {
  Set-NetFirewallRule -DisplayName $ruleName -Enabled True -Profile Private -Action Allow | Out-Null
} else {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
}

Write-Host "A porta TCP $port foi liberada somente para redes Privadas."
$addresses = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object -ExpandProperty IPAddress -Unique
foreach ($address in $addresses) {
  Write-Host "Endereco para configurar nos clientes: http://${address}:$port"
}
