# Run by the "VaultAgent 每日簡報" scheduled task: build today's briefing and write it into the daily note.
$env:Path = "$env:USERPROFILE\.local\bin;$env:Path"
$env:PYTHONIOENCODING = "utf-8"
Set-Location $PSScriptRoot
$log = Join-Path $PSScriptRoot "data\scheduled-briefing.log"
"[$(Get-Date -Format s)] start" | Out-File -Append -Encoding utf8 $log
uv run python briefing.py --daily-note 2>&1 | ForEach-Object { "$_" } | Out-File -Append -Encoding utf8 $log
"[$(Get-Date -Format s)] exit $LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
