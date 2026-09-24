[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$clientRoot = Join-Path $projectRoot 'src-tauri-client'
$releaseRoot = Join-Path $projectRoot 'release'

$cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if (Test-Path -LiteralPath (Join-Path $cargoBin 'cargo.exe')) {
  $env:Path = "$cargoBin;$env:Path"
}
if (-not (Get-Command cargo.exe -ErrorAction SilentlyContinue)) {
  throw 'Rust/Cargo nao foi encontrado. Instale com rustup-init.exe e abra novamente o PowerShell.'
}

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (Test-Path -LiteralPath $vswhere) {
  $vsInstall = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  if ($vsInstall) {
    $devCommand = Join-Path $vsInstall 'Common7\Tools\VsDevCmd.bat'
    $environmentLines = & cmd.exe /s /c "`"$devCommand`" -no_logo -arch=x64 -host_arch=x64 && set"
    foreach ($line in $environmentLines) {
      $separator = $line.IndexOf('=')
      if ($separator -gt 0) {
        [Environment]::SetEnvironmentVariable($line.Substring(0, $separator), $line.Substring($separator + 1), 'Process')
      }
    }
  }
}

if (-not (Get-Command link.exe -ErrorAction SilentlyContinue)) {
  throw 'O compilador C++ do Visual Studio nao foi encontrado. Instale Desktop development with C++ no Visual Studio Build Tools.'
}

if (Test-Path -LiteralPath 'E:\') {
  $env:CARGO_TARGET_DIR = 'E:\WhacriBuildTools\cargo-target-client'
} else {
  $env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'WhacriBuildTools\cargo-target-client'
}
New-Item -ItemType Directory -Path $env:CARGO_TARGET_DIR -Force | Out-Null

Push-Location $clientRoot
try {
  & (Join-Path $projectRoot 'node_modules\.bin\tauri.cmd') build --bundles nsis
  if ($LASTEXITCODE -ne 0) { throw 'A compilacao do instalador Cliente falhou.' }
} finally {
  Pop-Location
}

$bundleRoot = Join-Path $env:CARGO_TARGET_DIR 'release\bundle\nsis'
$installer = Get-ChildItem $bundleRoot -Filter 'Whacri-GLPI-Cliente_*-setup.exe' -File |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $installer) {
  throw "Instalador Cliente NSIS nao encontrado em $bundleRoot"
}

New-Item -ItemType Directory -Path $releaseRoot -Force | Out-Null
$oldInstallers = Get-ChildItem -LiteralPath $releaseRoot -Filter 'Whacri-GLPI-Cliente_*-setup.exe' -File -ErrorAction SilentlyContinue
foreach ($oldInstaller in $oldInstallers) {
  if ($oldInstaller.DirectoryName -eq $releaseRoot) {
    Remove-Item -LiteralPath $oldInstaller.FullName -Force
  }
}
$releaseInstaller = Join-Path $releaseRoot $installer.Name
Copy-Item -LiteralPath $installer.FullName -Destination $releaseInstaller -Force
& powershell.exe -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'sign-file.ps1') -Path $releaseInstaller
if ($LASTEXITCODE -ne 0) { throw 'A assinatura do instalador Cliente falhou.' }
Write-Host "Instalador Cliente pronto: $releaseInstaller"
