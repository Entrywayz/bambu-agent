@echo off
setlocal
cd /d "%~dp0"
set "MODE=panel"
if "%~1"=="--3d" set "MODE=gpu"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows.ps1" -Mode %MODE%
if errorlevel 1 pause
