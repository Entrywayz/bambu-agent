@echo off
cd /d "%~dp0.."
wsl.exe -- bash scripts/setup-flito.sh
if errorlevel 1 exit /b 1
wsl.exe -- bash scripts/start-flito.sh
