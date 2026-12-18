$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!(Get-Command node -ErrorAction SilentlyContinue) -or [int](node -p "process.versions.node.split('.')[0]") -lt 22) {throw 'Install Node 22.12+ or Node 24.'}
if (!(Test-Path .\.venv\Scripts\python.exe)) {
    if (Get-Command uv -ErrorAction SilentlyContinue) {uv venv --python 3.12 --seed .venv}
    elseif (Get-Command py -ErrorAction SilentlyContinue) {py -3.12 -m venv .venv}
    else {python -m venv .venv}
    if ($LASTEXITCODE) {throw 'Install Python 3.12 or uv first.'}
}
& .\.venv\Scripts\python.exe scripts\setup.py
if ($LASTEXITCODE) {throw 'Setup failed. See the error above.'}
