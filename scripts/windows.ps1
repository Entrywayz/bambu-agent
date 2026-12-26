param([string]$Mode)
$ErrorActionPreference = 'Stop'
if (!$env:PORT) { $env:PORT = '8000' }
$presets = Join-Path $env:APPDATA 'OrcaSlicer\user'
if (!$env:ORCA_USER_DIR -and (Test-Path $presets)) { $env:ORCA_USER_DIR = $presets }
$env:WSLENV = "ORCA_USER_DIR/p:PORT:FLITO_PORT:FLITO_CUDA_ARCH:FLITO_CHECKPOINT:MAX_JOBS:" + $env:WSLENV
if ($Mode -eq 'gpu') {
    wsl.exe -- bash ./start.sh windows --3d
    if ($LASTEXITCODE) { throw 'Check WSL2 and Docker Desktop WSL integration' }
} else {
    $env:ENABLE_3D = '0'
    docker compose -f docker-compose.yml -f compose.windows.yml up -d --build
    if ($LASTEXITCODE) { throw 'Check Docker Desktop' }
    curl.exe -fsS --retry 30 --retry-connrefused --retry-delay 1 "http://127.0.0.1:$env:PORT/api/settings" -o NUL
    if ($LASTEXITCODE) { throw 'Panel did not start' }
}
Start-Process "http://127.0.0.1:$env:PORT"
