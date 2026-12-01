# Registers (or removes) the Windows Task Scheduler job that starts ForgeAi at login for the current user.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts/register_autostart.ps1          (register)
#         powershell -ExecutionPolicy Bypass -File scripts/register_autostart.ps1 -Remove  (unregister)
param([switch]$Remove)
$taskName = 'ForgeAi autostart'
if ($Remove) {
  schtasks /Delete /TN $taskName /F
  exit $LASTEXITCODE
}
$script = (Resolve-Path (Join-Path $PSScriptRoot 'autostart_forgeai.ps1')).Path
$action = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
schtasks /Create /TN $taskName /TR $action /SC ONLOGON /RL LIMITED /F
exit $LASTEXITCODE
