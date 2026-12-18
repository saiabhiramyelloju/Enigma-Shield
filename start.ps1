$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
& .\.venv\Scripts\python.exe scripts\start.py
if ($LASTEXITCODE) {throw 'Start failed. See the error above.'}
