# Auto-commit vault changes after each Claude turn (Claude Code Stop hook).
# Vault path comes from CLAUDE_PROJECT_DIR (set by Claude Code) or the first argument.
param([string]$Vault = $env:CLAUDE_PROJECT_DIR)

$ErrorActionPreference = 'Stop'
if (-not $Vault -or -not (Test-Path (Join-Path $Vault '.git'))) { exit 0 }

git -C $Vault add -A
git -C $Vault diff --cached --quiet
if ($LASTEXITCODE -eq 0) { exit 0 }   # nothing changed

$files = @(git -C $Vault diff --cached --name-only)
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
$msg = "agent: $stamp ($($files.Count) files)"
$body = ($files | Select-Object -First 20) -join "`n"

git -C $Vault -c core.quotepath=false commit -q -m $msg -m $body
if ($LASTEXITCODE -eq 0) {
    Write-Output (@{ systemMessage = "vault auto-commit: $($files.Count) files" } | ConvertTo-Json -Compress)
}
