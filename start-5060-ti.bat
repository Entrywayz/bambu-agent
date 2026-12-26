@echo off
setlocal
cd /d "%~dp0"
set "PANEL_WSL_CONFIG=%USERPROFILE%\.wslconfig"
set "PANEL_SWAP_DIR=%TEMP%"
set "WSLENV=PANEL_WSL_CONFIG/p:PANEL_SWAP_DIR/p:%WSLENV%"
wsl.exe -- python3 -m scripts.wsl_profile
if errorlevel 1 (
  pause
  exit /b 1
)
set "FLITO_CUDA_ARCH=12.0"
call start.bat --3d
