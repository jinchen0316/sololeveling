# Start the Vault Agent dashboard and open it in the browser.
#   ./start-dashboard.ps1        only this computer can open it (http://127.0.0.1:8765)
#   ./start-dashboard.ps1 -Lan   phones on the same Wi-Fi can open it too, after scanning the
#                                「手機連線」 QR code (an access token; this computer never needs it)
param([switch]$Lan)
$env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
Set-Location $PSScriptRoot

# Build the React front-end on first run (or after deleting web\dist).
if (-not (Test-Path "web\dist\index.html")) {
    Push-Location web
    if (-not (Test-Path "node_modules")) { npm install }
    npm run build
    Pop-Location
}

$hostAddr = if ($Lan) { "0.0.0.0" } else { "127.0.0.1" }
Start-Process "http://127.0.0.1:8765"
uv run uvicorn dashboard:app --host $hostAddr --port 8765
