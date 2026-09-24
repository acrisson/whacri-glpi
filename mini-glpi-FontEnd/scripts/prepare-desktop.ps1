[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$projectRoot = Split-Path -Parent $PSScriptRoot
$workspaceRoot = Split-Path -Parent $projectRoot
$backendRoot = Join-Path $workspaceRoot 'evehx-Back'
$tauriRoot = Join-Path $projectRoot 'src-tauri'
$resourcesRoot = Join-Path $tauriRoot 'resources'

function Assert-PathInsideProject {
  param([Parameter(Mandatory = $true)][string]$Path)

  $resolvedProject = [System.IO.Path]::GetFullPath($projectRoot).TrimEnd('\')
  $resolvedPath = [System.IO.Path]::GetFullPath($Path)
  if (-not $resolvedPath.StartsWith("$resolvedProject\", [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Caminho gerado fora do projeto: $resolvedPath"
  }
}

function Find-Maven {
  if ($env:WHACRI_MAVEN_HOME) {
    $candidate = Join-Path $env:WHACRI_MAVEN_HOME 'bin\mvn.cmd'
    if (Test-Path -LiteralPath $candidate) { return $candidate }
  }

  $command = Get-Command mvn.cmd -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $knownCandidates = @(
    'D:\siteSup\.tools\apache-maven-3.9.9\bin\mvn.cmd',
    'D:\siteSup\apache-maven-3.9.9-bin\apache-maven-3.9.9\bin\mvn.cmd'
  )
  foreach ($candidate in $knownCandidates) {
    if (Test-Path -LiteralPath $candidate) { return $candidate }
  }

  $wrapperCandidates = Get-ChildItem (Join-Path $env:USERPROFILE '.m2\wrapper\dists') `
    -Filter mvn.cmd -Recurse -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty FullName
  if ($wrapperCandidates) { return @($wrapperCandidates)[0] }

  throw 'Apache Maven nao foi encontrado. Instale o Maven 3.9 ou defina WHACRI_MAVEN_HOME.'
}

function Find-PostgresHome {
  if ($env:WHACRI_POSTGRES_HOME -and (Test-Path -LiteralPath (Join-Path $env:WHACRI_POSTGRES_HOME 'bin\initdb.exe'))) {
    return $env:WHACRI_POSTGRES_HOME
  }

  $postgresRoot = Join-Path $env:ProgramFiles 'PostgreSQL'
  $installations = Get-ChildItem $postgresRoot -Directory -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Name -replace '[^0-9]', '') } -Descending
  foreach ($installation in $installations) {
    if (Test-Path -LiteralPath (Join-Path $installation.FullName 'bin\initdb.exe')) {
      return $installation.FullName
    }
  }

  throw 'PostgreSQL nao foi encontrado na maquina de compilacao. Instale o PostgreSQL 18 ou defina WHACRI_POSTGRES_HOME.'
}

function Copy-Tree {
  param(
    [Parameter(Mandatory = $true)][string]$Source,
    [Parameter(Mandatory = $true)][string]$Destination
  )

  New-Item -ItemType Directory -Path $Destination -Force | Out-Null
  & robocopy.exe $Source $Destination /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -gt 7) {
    throw "Falha ao copiar $Source para $Destination (robocopy $LASTEXITCODE)."
  }
}

function Get-BuildCacheRoot {
  if (Test-Path -LiteralPath 'E:\') {
    return 'E:\WhacriBuildTools'
  }
  return Join-Path $env:LOCALAPPDATA 'WhacriBuildTools'
}

function Get-Sha256Hex {
  param([Parameter(Mandatory = $true)][string]$Path)

  $stream = [System.IO.File]::OpenRead($Path)
  $algorithm = [System.Security.Cryptography.SHA256]::Create()
  try {
    $hash = $algorithm.ComputeHash($stream)
    return ([System.BitConverter]::ToString($hash)).Replace('-', '').ToLowerInvariant()
  } finally {
    $algorithm.Dispose()
    $stream.Dispose()
  }
}

function Write-InstallerHooks {
  $templatePath = Join-Path $PSScriptRoot 'installer-hooks.template.nsh'
  $stopScriptPath = Join-Path $PSScriptRoot 'stop-installed-server.ps1'
  $hookPath = Join-Path $tauriRoot 'installer-hooks.nsh'

  foreach ($required in @($templatePath, $stopScriptPath)) {
    if (-not (Test-Path -LiteralPath $required)) {
      throw "Arquivo necessario para o instalador nao encontrado: $required"
    }
  }

  $template = [System.IO.File]::ReadAllText($templatePath)
  $stopScript = [System.IO.File]::ReadAllText($stopScriptPath)
  $encodedScript = [System.Convert]::ToBase64String(
    [System.Text.Encoding]::Unicode.GetBytes($stopScript)
  )
  $hookContent = $template.Replace('__WHACRI_STOP_SCRIPT_BASE64__', $encodedScript)
  if ($hookContent -eq $template) {
    throw 'O modelo do gancho NSIS nao contem o marcador do script de parada.'
  }

  Assert-PathInsideProject -Path $hookPath
  [System.IO.File]::WriteAllText($hookPath, $hookContent, [System.Text.UTF8Encoding]::new($false))
  Write-Host 'Protecao de atualizacao do instalador preparada.'
}

Write-InstallerHooks

if (-not (Test-Path -LiteralPath $backendRoot)) {
  throw "Backend nao encontrado em $backendRoot"
}

$maven = Find-Maven
$postgresHome = Find-PostgresHome
$nodeExe = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $nodeExe) {
  $nodeExe = Join-Path $env:ProgramFiles 'node.exe'
}
if (-not (Test-Path -LiteralPath $nodeExe)) {
  throw 'Node.js nao foi encontrado na maquina de compilacao.'
}

Write-Host 'Compilando frontend e servidor local...'
Push-Location $projectRoot
try {
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Falha na compilacao do frontend.' }
} finally {
  Pop-Location
}

Write-Host 'Compilando backend Spring Boot...'
Push-Location $backendRoot
try {
  & $maven -q -DskipTests package
  if ($LASTEXITCODE -ne 0) { throw 'Falha na compilacao do backend.' }
} finally {
  Pop-Location
}

$backendJar = Join-Path $backendRoot 'target\mini-glpi-backend-1.0.0.jar'
if (-not (Test-Path -LiteralPath $backendJar)) {
  throw "JAR do backend nao encontrado em $backendJar"
}

Assert-PathInsideProject -Path $resourcesRoot
if (Test-Path -LiteralPath $resourcesRoot) {
  Remove-Item -LiteralPath $resourcesRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $resourcesRoot -Force | Out-Null

Write-Host 'Preparando backend, Node.js e arquivos web...'
$backendDestination = Join-Path $resourcesRoot 'backend'
$nodeDestination = Join-Path $resourcesRoot 'node'
$webDestination = Join-Path $resourcesRoot 'web'
$licensesDestination = Join-Path $resourcesRoot 'licenses'
New-Item -ItemType Directory -Path $backendDestination, $nodeDestination, $webDestination, $licensesDestination -Force | Out-Null
Copy-Item -LiteralPath $backendJar -Destination (Join-Path $backendDestination 'mini-glpi-backend.jar')
Copy-Item -LiteralPath $nodeExe -Destination (Join-Path $nodeDestination 'node.exe')
Copy-Item -LiteralPath (Join-Path $projectRoot 'dist\server.cjs') -Destination (Join-Path $nodeDestination 'server.cjs')
Copy-Item -LiteralPath (Join-Path $projectRoot 'dist\index.html') -Destination $webDestination
Copy-Tree -Source (Join-Path $projectRoot 'dist\assets') -Destination (Join-Path $webDestination 'assets')

Write-Host 'Preparando Java 21 portatil...'
$buildCacheRoot = Get-BuildCacheRoot
$javaCache = Join-Path $buildCacheRoot 'temurin-jre-21'
$javaExe = Join-Path $javaCache 'bin\java.exe'
if (-not (Test-Path -LiteralPath $javaExe)) {
  New-Item -ItemType Directory -Path $buildCacheRoot -Force | Out-Null
  $javaArchive = Join-Path $buildCacheRoot 'temurin-jre-21.zip'
  $javaExtract = Join-Path $buildCacheRoot 'temurin-jre-21-extract'
  if (Test-Path -LiteralPath $javaExtract) {
    Remove-Item -LiteralPath $javaExtract -Recurse -Force
  }
  New-Item -ItemType Directory -Path $javaExtract -Force | Out-Null
  Invoke-WebRequest `
    -Uri 'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jre/hotspot/normal/eclipse' `
    -OutFile $javaArchive
  Expand-Archive -LiteralPath $javaArchive -DestinationPath $javaExtract -Force
  $extractedJava = Get-ChildItem $javaExtract -Directory | Select-Object -First 1
  if (-not $extractedJava -or -not (Test-Path -LiteralPath (Join-Path $extractedJava.FullName 'bin\java.exe'))) {
    throw 'O pacote Java 21 baixado nao possui bin\java.exe.'
  }
  Move-Item -LiteralPath $extractedJava.FullName -Destination $javaCache
  Remove-Item -LiteralPath $javaExtract -Recurse -Force
  Remove-Item -LiteralPath $javaArchive -Force
}
$javaDestination = Join-Path $resourcesRoot 'java'
Copy-Tree -Source $javaCache -Destination $javaDestination

Write-Host 'Preparando PostgreSQL portatil...'
$postgresDestination = Join-Path $resourcesRoot 'postgresql'
$postgresBinDestination = Join-Path $postgresDestination 'bin'
Copy-Tree -Source (Join-Path $postgresHome 'bin') -Destination $postgresBinDestination
Copy-Tree -Source (Join-Path $postgresHome 'lib') -Destination (Join-Path $postgresDestination 'lib')
Copy-Tree -Source (Join-Path $postgresHome 'share') -Destination (Join-Path $postgresDestination 'share')
$runtimePatterns = @('vcruntime140*.dll', 'msvcp140*.dll', 'concrt140.dll')
foreach ($runtimePattern in $runtimePatterns) {
  Get-ChildItem (Join-Path $javaDestination 'bin') -Filter $runtimePattern -File -ErrorAction SilentlyContinue |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $postgresBinDestination -Force }
}
$postgresLicense = Join-Path $postgresHome 'server_license.txt'
if (Test-Path -LiteralPath $postgresLicense) {
  Copy-Item -LiteralPath $postgresLicense -Destination (Join-Path $licensesDestination 'POSTGRESQL.txt')
}

$releaseRoot = Join-Path $projectRoot 'release'
$clientInstaller = Get-ChildItem -LiteralPath $releaseRoot -Filter 'Whacri-GLPI-Cliente_*-setup.exe' -File -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if ($clientInstaller) {
  Write-Host 'Incluindo a atualizacao do aplicativo cliente no servidor...'
  $clientUpdateDestination = Join-Path $resourcesRoot 'client-update'
  New-Item -ItemType Directory -Path $clientUpdateDestination -Force | Out-Null
  Copy-Item -LiteralPath $clientInstaller.FullName -Destination (Join-Path $clientUpdateDestination $clientInstaller.Name) -Force
  $clientVersion = if ($clientInstaller.BaseName -match '_([0-9]+\.[0-9]+\.[0-9]+)_') { $Matches[1] } else { '0.0.0' }
  $clientManifest = [ordered]@{
    version = $clientVersion
    fileName = $clientInstaller.Name
    sha256 = Get-Sha256Hex -Path $clientInstaller.FullName
  }
  $clientManifestJson = $clientManifest | ConvertTo-Json
  [System.IO.File]::WriteAllText(
    (Join-Path $clientUpdateDestination 'manifest.json'),
    $clientManifestJson,
    [System.Text.UTF8Encoding]::new($false)
  )
} else {
  Write-Warning 'Nenhum instalador Cliente foi encontrado. Execute npm run installers para publicar atualizacoes do cliente.'
}

$nodeMajor = (& $nodeExe -p "process.versions.node.split('.')[0]").Trim()
try {
  Invoke-WebRequest -Uri "https://raw.githubusercontent.com/nodejs/node/v$nodeMajor.x/LICENSE" `
    -OutFile (Join-Path $licensesDestination 'NODEJS.txt')
} catch {
  Write-Warning 'Nao foi possivel baixar a licenca do Node.js durante esta execucao.'
}

$resourceSize = (Get-ChildItem $resourcesRoot -File -Recurse | Measure-Object Length -Sum).Sum
Write-Host ("Recursos do instalador preparados: {0:N1} MB" -f ($resourceSize / 1MB))
