@echo off
REM One-click запуск bambu-agent на Windows (Docker Desktop + WSL2 + GPU).
REM Требует: Docker Desktop с включённым GPU (NVIDIA Container Toolkit в WSL2).
cd /d "%~dp0"

echo == Проверка Docker...
docker info >nul 2>&1
if errorlevel 1 (
  echo Docker Desktop не запущен. Запускаю и жду...
  start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
  timeout /t 25 /nobreak >nul
)

echo == Подъём стека (Ollama + FLiTo + панель)...
set OLLAMA_BASE_URL=http://ollama:11434
set FLITO_URL=http://flito:8001
docker compose --profile gpu up -d --build

echo == Открываю http://localhost:8000 ...
timeout /t 5 /nobreak >nul
start http://localhost:8000
