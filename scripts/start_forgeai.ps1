# Starts all of ForgeAi: the voice service (Docker) and the dashboard (host), safe to run again at any time.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts/start_forgeai.ps1 [-Port 3000]   (or double-click start.cmd)
param([int]$Port = 3000)
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root

# Docker Desktop does not start on its own at login (its AutoStart is off), so start it here when it is not answering.
& docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Output 'Docker Desktop is not running; starting it (this can take a minute)...'
  docker desktop start --timeout 300
  if ($LASTEXITCODE -ne 0) { Write-Output 'Docker Desktop did not start in 5 minutes.'; exit 1 }
}

Write-Output 'Starting the voice service (docker compose up -d narrative-factory)...'
docker compose up -d narrative-factory
if ($LASTEXITCODE -ne 0) { Write-Output 'Docker failed. Is Docker Desktop running?'; exit 1 }

# start_dashboard.ps1 exits 1 when the port is taken, which here just means the dashboard is already running.
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
  Write-Output "Dashboard already running on http://127.0.0.1:$Port"
} else {
  & (Join-Path $PSScriptRoot 'start_dashboard.ps1') -Port $Port
}

# Wait until the dashboard answers, so "done" means it works.
for ($i = 0; $i -lt 30; $i++) {
  try { Invoke-WebRequest "http://127.0.0.1:$Port" -UseBasicParsing -TimeoutSec 2 | Out-Null; Write-Output "Ready: http://127.0.0.1:$Port"; exit 0 } catch { Start-Sleep -Seconds 1 }
}
Write-Output "Dashboard did not answer in 30 s. Check output/logs/dashboard.err.log"
exit 1
