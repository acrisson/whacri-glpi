[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$projectRoot = Split-Path -Parent $PSScriptRoot
$resourceRoot = Join-Path $projectRoot 'src-tauri\resources'
$testBase = if (Test-Path -LiteralPath 'E:\') { 'E:\WhacriBuildTools' } else { $env:TEMP }
$testRoot = Join-Path $testBase ("desktop-stack-test-{0}" -f [guid]::NewGuid().ToString('N'))
$dataRoot = Join-Path $testRoot 'postgresql\data'
$logRoot = Join-Path $testRoot 'logs'
$postgresBin = Join-Path $resourceRoot 'postgresql\bin'
$backendProcess = $null
$frontendProcess = $null
$postgresStarted = $false
$testSucceeded = $false

function Get-FreePort {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  try { return ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port } finally { $listener.Stop() }
}

function Wait-Http {
  param(
    [Parameter(Mandatory = $true)][string]$Url,
    [Parameter(Mandatory = $true)][System.Diagnostics.Process]$Process,
    [int]$TimeoutSeconds = 90
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if ($Process.HasExited) { throw "O processo encerrou antes de responder em $Url." }
    try {
      return Invoke-RestMethod -Uri $Url -TimeoutSec 2
    } catch {
      Start-Sleep -Milliseconds 300
    }
  }
  throw "Tempo esgotado aguardando $Url."
}

New-Item -ItemType Directory -Path $dataRoot, $logRoot -Force | Out-Null
$databasePassword = ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))
$workflowKey = ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))
$adminPassword = 'TesteLocal!2026'
$passwordFile = Join-Path $testRoot 'initdb-password.tmp'
$postgresPort = Get-FreePort
$backendPort = Get-FreePort
$frontendPort = Get-FreePort

try {
  Write-Host 'Teste: criando cluster PostgreSQL...'
  Set-Content -LiteralPath $passwordFile -Value $databasePassword -NoNewline -Encoding Ascii
  & (Join-Path $postgresBin 'initdb.exe') -D $dataRoot -U postgres --pwfile=$passwordFile `
    --auth-host=scram-sha-256 --auth-local=scram-sha-256 --encoding=UTF8 --locale=C | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'initdb falhou no teste integrado.' }
  Remove-Item -LiteralPath $passwordFile -Force

  Write-Host 'Teste: iniciando PostgreSQL...'
  $postgresStart = Start-Process -FilePath (Join-Path $postgresBin 'pg_ctl.exe') `
    -ArgumentList 'start', '-D', $dataRoot, '-l', (Join-Path $logRoot 'postgresql.log'), `
      '-o', "`"-h 127.0.0.1 -p $postgresPort`"", '-w', '-t', '60' `
    -WindowStyle Hidden -PassThru
  $postgresStart.WaitForExit()
  if ($postgresStart.ExitCode -ne 0) { throw 'PostgreSQL falhou no teste integrado.' }
  $postgresStarted = $true

  Write-Host 'Teste: criando banco evehx_db...'
  $env:PGPASSWORD = $databasePassword
  & (Join-Path $postgresBin 'createdb.exe') -h 127.0.0.1 -p $postgresPort -U postgres -E UTF8 evehx_db
  if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel criar evehx_db no teste integrado.' }

  Write-Host 'Teste: iniciando backend Spring Boot...'
  $env:SERVER_ADDRESS = '127.0.0.1'
  $env:SERVER_PORT = $backendPort.ToString()
  $env:DB_URL = "jdbc:postgresql://127.0.0.1:$postgresPort/evehx_db"
  $env:DB_USERNAME = 'postgres'
  $env:DB_PASSWORD = $databasePassword
  $env:WORKFLOW_INTERNAL_KEY = $workflowKey
  $env:BOOTSTRAP_ADMIN_ENABLED = 'false'
  $env:JPA_DDL_AUTO = 'update'
  $env:WORKFLOW_MAIL_ENABLED = 'false'
  $backendProcess = Start-Process -FilePath (Join-Path $resourceRoot 'java\bin\java.exe') `
    -ArgumentList '-Dfile.encoding=UTF-8', '-jar', (Join-Path $resourceRoot 'backend\mini-glpi-backend.jar') `
    -WorkingDirectory $testRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logRoot 'backend.log') `
    -RedirectStandardError (Join-Path $logRoot 'backend-error.log')
  Write-Host ("Teste: backend iniciado com PID {0}." -f $backendProcess.Id)
  $health = Wait-Http -Url "http://127.0.0.1:$backendPort/health" -Process $backendProcess
  if ($health.status -ne 'UP') { throw 'Health check do backend retornou resposta inesperada.' }

  Write-Host 'Teste: iniciando servidor do frontend...'
  $env:NODE_ENV = 'production'
  $env:HOST = '0.0.0.0'
  $env:PORT = $frontendPort.ToString()
  $env:APP_DIST_DIR = Join-Path $resourceRoot 'web'
  $env:APP_PUBLIC_URL = "http://127.0.0.1:$frontendPort"
  $env:CLIENT_UPDATE_DIR = Join-Path $resourceRoot 'client-update'
  $env:SPRING_BOOT_URL = "http://127.0.0.1:$backendPort"
  $env:ALLOW_CUSTOM_BACKEND_URL = 'false'
  $env:WORKFLOW_BACKEND_ENABLED = 'false'
  $frontendProcess = Start-Process -FilePath (Join-Path $resourceRoot 'node\node.exe') `
    -ArgumentList (Join-Path $resourceRoot 'node\server.cjs') -WorkingDirectory $testRoot `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logRoot 'frontend.log') `
    -RedirectStandardError (Join-Path $logRoot 'frontend-error.log')
  Write-Host ("Teste: frontend iniciado com PID {0}." -f $frontendProcess.Id)
  Wait-Http -Url "http://127.0.0.1:$frontendPort/health" -Process $frontendProcess -TimeoutSeconds 30 | Out-Null

  $serverInfo = Invoke-RestMethod -Uri "http://127.0.0.1:$frontendPort/api/server-info"
  if ($serverInfo.port -ne $frontendPort) { throw 'O endpoint de informacoes do Servidor retornou uma porta incorreta.' }
  $clientManifest = Invoke-RestMethod -Uri "http://127.0.0.1:$frontendPort/api/client-update/manifest"
  if ($clientManifest.version -ne '0.3.0' -or -not $clientManifest.sha256) {
    throw 'O manifesto de atualizacao do Cliente nao foi publicado corretamente.'
  }

  $spoofStatus = 0
  try {
    Invoke-WebRequest -Uri "http://127.0.0.1:$frontendPort/api/usuarios" -Headers @{
      'X-GLPI-User-Email' = 'invasor@teste.local'
      'X-GLPI-User-Role' = 'ADMIN'
    } -UseBasicParsing | Out-Null
    $spoofStatus = 200
  } catch {
    $spoofStatus = [int]$_.Exception.Response.StatusCode
  }
  if ($spoofStatus -ne 401) { throw "Um perfil enviado pelo navegador nao autenticado recebeu HTTP $spoofStatus em vez de 401." }

  Write-Host 'Teste: validando primeiro acesso...'
  $status = Invoke-RestMethod -Uri "http://127.0.0.1:$frontendPort/api/bootstrap/status"
  if (-not $status.required) { throw 'O banco novo nao solicitou a criacao do primeiro administrador.' }

  $payload = @{ email = 'admin.teste@whacri.local'; senha = $adminPassword } | ConvertTo-Json
  $bootstrap = Invoke-RestMethod -Uri "http://127.0.0.1:$frontendPort/api/bootstrap" `
    -Method Post -ContentType 'application/json' -Body $payload
  if ($bootstrap.role -ne 'ADMIN') { throw 'A primeira conta nao recebeu o perfil ADMIN.' }

  $login = Invoke-RestMethod -Uri "http://127.0.0.1:$frontendPort/api/auth/login" `
    -Method Post -ContentType 'application/json' -Body $payload
  if (-not $login.token -or $login.user.role -ne 'ADMIN') {
    throw 'O login do primeiro administrador nao foi concluido.'
  }

  Write-Host 'Teste: reiniciando o servidor Node e restaurando a sessao pelo backend...'
  Stop-Process -Id $frontendProcess.Id -Force
  $frontendProcess.WaitForExit()
  $frontendProcess = Start-Process -FilePath (Join-Path $resourceRoot 'node\node.exe') `
    -ArgumentList (Join-Path $resourceRoot 'node\server.cjs') -WorkingDirectory $testRoot `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logRoot 'frontend-restart.log') `
    -RedirectStandardError (Join-Path $logRoot 'frontend-restart-error.log')
  Wait-Http -Url "http://127.0.0.1:$frontendPort/health" -Process $frontendProcess -TimeoutSeconds 30 | Out-Null
  $usuariosDepoisDoReinicio = Invoke-RestMethod -Uri "http://127.0.0.1:$frontendPort/api/usuarios" -Headers @{
    Authorization = $login.token
  }
  if (@($usuariosDepoisDoReinicio).Count -ne 1) {
    throw 'A sessao valida nao foi restaurada depois do reinicio do servidor Node.'
  }

  $testSucceeded = $true
  Write-Host 'Teste integrado concluido: banco novo, primeiro ADMIN, seguranca e restauracao da sessao funcionando.'
} finally {
  if ($frontendProcess -and -not $frontendProcess.HasExited) {
    Stop-Process -Id $frontendProcess.Id -Force -ErrorAction SilentlyContinue
  }
  if ($backendProcess -and -not $backendProcess.HasExited) {
    Stop-Process -Id $backendProcess.Id -Force -ErrorAction SilentlyContinue
  }
  if ($postgresStarted) {
    $postgresStop = Start-Process -FilePath (Join-Path $postgresBin 'pg_ctl.exe') `
      -ArgumentList 'stop', '-D', $dataRoot, '-m', 'fast', '-w', '-t', '30' `
      -WindowStyle Hidden -PassThru
    $postgresStop.WaitForExit()
  }
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue

  if ($testSucceeded -and (Test-Path -LiteralPath $testRoot)) {
    $resolvedBase = [System.IO.Path]::GetFullPath($testBase).TrimEnd('\')
    $resolvedTest = [System.IO.Path]::GetFullPath($testRoot)
    if ($resolvedTest.StartsWith("$resolvedBase\desktop-stack-test-", [System.StringComparison]::OrdinalIgnoreCase)) {
      Remove-Item -LiteralPath $resolvedTest -Recurse -Force
    }
  } elseif (-not $testSucceeded) {
    Write-Warning "Os logs do teste com falha foram preservados em $testRoot"
  }
}
