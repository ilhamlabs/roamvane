$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

if (-not (Test-Path ".venv\Scripts\python.exe")) {
    throw "Virtual environment missing. Run .\scripts\setup.ps1 first."
}

$env:PYTHONPATH = Join-Path $RootDir "backend"
& .\.venv\Scripts\python.exe -m app.main
