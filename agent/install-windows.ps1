# VGR counter printer agent: start automatically when you log in to Windows (ADR 0018).
# Run from this folder:  powershell -ExecutionPolicy Bypass -File install-windows.ps1
# Remove later:          powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Remove
param([switch]$Remove)
$ErrorActionPreference = "Stop"
$TaskName = "VGR Printer Agent"

if ($Remove) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed. The agent will no longer start with Windows."
  exit 0
}

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "Node.js is not installed. Install the LTS version from nodejs.org, then run this again." }
if (-not (Test-Path (Join-Path $dir "dist\agent.mjs"))) { throw "Run 'npm install' and then 'npm run build' in this folder first." }
if (-not (Test-Path (Join-Path $dir ".env"))) { throw "Copy .env.example to .env and fill in VGR_URL, VGR_AGENT_KEY and PRINTER first." }

# Hidden window; everything the agent says goes to agent.log in this folder
$agent = Join-Path $dir "dist\agent.mjs"
$logFile = Join-Path $dir "agent.log"
$command = "& '$node' '$agent' *>> '$logFile'"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -Command `"$command`"" -WorkingDirectory $dir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Description "Prints VGR Boutique bills on this laptop's printer" -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Write-Host "Done. The printer agent is running and will start every time you log in."
Write-Host "In the app: Settings > Automatic print & WhatsApp > Counter printer should say 'ready to print'."
