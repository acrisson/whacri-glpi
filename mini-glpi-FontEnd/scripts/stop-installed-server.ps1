[CmdletBinding()]
param()

$ErrorActionPreference = 'SilentlyContinue'

$installRoot = [System.IO.Path]::GetFullPath(
  [System.IO.Path]::Combine($env:LOCALAPPDATA, 'Whacri-GLPI')
).TrimEnd('\')
$installPrefix = "$installRoot\"
$dataRoot = [System.IO.Path]::Combine(
  $env:LOCALAPPDATA,
  'com.whacri.glpi',
  'postgresql',
  'data'
)
$logPath = [System.IO.Path]::Combine($env:TEMP, 'whacri-installer-stop.log')

function Write-StopLog {
  param([Parameter(Mandatory = $true)][string]$Message)

  try {
    $line = "{0:yyyy-MM-dd HH:mm:ss} {1}{2}" -f [DateTime]::Now, $Message, [Environment]::NewLine
    [System.IO.File]::AppendAllText($logPath, $line, [System.Text.Encoding]::UTF8)
  } catch {
    # O log nao pode impedir a instalacao.
  }
}

function Get-WhacriProcesses {
  $result = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()
  foreach ($process in [System.Diagnostics.Process]::GetProcesses()) {
    try {
      $executablePath = $process.MainModule.FileName
      if (-not $executablePath) { continue }

      $fullPath = [System.IO.Path]::GetFullPath($executablePath)
      $fileName = [System.IO.Path]::GetFileName($fullPath)
      if (
        $fullPath.StartsWith($installPrefix, [System.StringComparison]::OrdinalIgnoreCase) -and
        -not $fileName.Equals('uninstall.exe', [System.StringComparison]::OrdinalIgnoreCase)
      ) {
        $result.Add($process)
        continue
      }
    } catch {
      # Processos protegidos ou de outros usuarios podem negar MainModule.
    }
    $process.Dispose()
  }
  return $result.ToArray()
}

Write-StopLog "Inicio da parada. Instalacao: $installRoot"

# Para primeiro o cluster correto de forma consistente. Se ele ja estiver
# parado ou o pg_ctl antigo falhar, a verificacao de processos abaixo assume.
$pgCtl = [System.IO.Path]::Combine($installRoot, 'postgresql', 'bin', 'pg_ctl.exe')
if ([System.IO.File]::Exists($pgCtl) -and [System.IO.Directory]::Exists($dataRoot)) {
  try {
    $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
    $startInfo.FileName = $pgCtl
    $startInfo.Arguments = "stop -D `"$dataRoot`" -m fast -w -t 30"
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true

    $pgControl = [System.Diagnostics.Process]::new()
    $pgControl.StartInfo = $startInfo
    [void]$pgControl.Start()
    if (-not $pgControl.WaitForExit(35000)) {
      $pgControl.Kill()
      [void]$pgControl.WaitForExit(5000)
    }
    Write-StopLog "pg_ctl finalizado com codigo $($pgControl.ExitCode)."
    $pgControl.Dispose()
  } catch {
    Write-StopLog "pg_ctl nao concluiu: $($_.Exception.Message)"
  }
}

# Encerra apenas executaveis carregados de dentro da pasta Whacri-GLPI.
# Isso alcanca java.exe, node.exe e postgres.exe orfaos sem tocar em programas
# homonimos instalados em outras pastas da maquina.
foreach ($process in @(Get-WhacriProcesses)) {
  try {
    Write-StopLog "Encerrando PID $($process.Id): $($process.MainModule.FileName)"
    $process.Kill()
    [void]$process.WaitForExit(10000)
  } catch {
    Write-StopLog "Falha ao encerrar PID $($process.Id): $($_.Exception.Message)"
  } finally {
    $process.Dispose()
  }
}

[System.Threading.Thread]::Sleep(1500)
$remaining = @(Get-WhacriProcesses)
if ($remaining.Count -gt 0) {
  foreach ($process in $remaining) {
    try { Write-StopLog "Ainda ativo PID $($process.Id): $($process.MainModule.FileName)" } catch {}
    $process.Dispose()
  }
  Write-StopLog 'Parada incompleta; instalacao cancelada para proteger os arquivos.'
  exit 1
}

Write-StopLog 'Todos os componentes instalados foram encerrados.'
exit 0
