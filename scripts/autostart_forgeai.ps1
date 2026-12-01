# Run at Windows login (registered by scripts/register_autostart.ps1). Waits for Docker Desktop to answer, then runs
# start_forgeai.ps1, which starts the voice container and the dashboard. Safe to run again.
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$log = Join-Path $root 'output/logs/autostart.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
function Log($msg) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Add-Content -Encoding utf8 $log }

Log 'Autostart: waiting for Docker Desktop'
$docker = $false
for ($i = 0; $i -lt 180; $i++) {
  & docker info *> $null
  if ($LASTEXITCODE -eq 0) { $docker = $true; break }
  Start-Sleep -Seconds 5
}
if (-not $docker) { Log 'Autostart: Docker did not answer in 15 minutes; not started'; exit 1 }

Log 'Autostart: Docker is up, starting ForgeAi'
# Write the child's output straight to the log file. Piping it back here kept this wrapper waiting on the child.
$child = Start-Process -FilePath powershell.exe -WindowStyle Hidden -PassThru -Wait `
  -ArgumentList '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'start_forgeai.ps1') `
  -RedirectStandardOutput (Join-Path $root 'output/logs/autostart.child.out.log') `
  -RedirectStandardError (Join-Path $root 'output/logs/autostart.child.err.log')
Log "Autostart: start_forgeai finished with exit code $($child.ExitCode)"
exit $child.ExitCode
