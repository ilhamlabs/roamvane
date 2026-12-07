$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

Write-Host "[Roamvane] Checking prerequisites..."
$pyCmd = if (Get-Command py -ErrorAction SilentlyContinue) { "py" } else { "python" }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 22.13+ is required to build the frontend."
}
Invoke-Checked -Program $pyCmd -Arguments @("-c", "import sys; assert sys.version_info >= (3,12), 'Python 3.12+ is required'")
Invoke-Checked -Program "node" -Arguments @("-e", "const [major,minor]=process.versions.node.split('.').map(Number); if (major<22 || (major===22 && minor<13)) process.exit(1)")

if (-not (Test-Path ".venv")) {
    Invoke-Checked -Program $pyCmd -Arguments @("-m", "venv", ".venv")
}

Invoke-Checked -Program ".\.venv\Scripts\python.exe" -Arguments @("-m", "pip", "install", "-r", ".\backend\requirements-runtime.lock")
Invoke-Checked -Program ".\.venv\Scripts\python.exe" -Arguments @("-m", "pip", "install", "--no-deps", "-e", ".\backend")

Write-Host "[Roamvane] Building frontend..."
Push-Location frontend
try {
    Invoke-Checked -Program "npm.cmd" -Arguments @("ci")
    Invoke-Checked -Program "npm.cmd" -Arguments @("run", "build")
} finally { Pop-Location }

New-Item -ItemType Directory -Force -Path "data" | Out-Null
Write-Host "[Roamvane] Setup complete. Starting http://localhost:3000 and http://127.0.0.1:3001/setup"
& (Join-Path $PSScriptRoot "start.ps1")
