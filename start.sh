#!/usr/bin/env bash
# One-click запуск bambu-agent (Linux, хост).
# Использование:  bash start.sh
set -uo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8000}"
[ -d .venv ] && PY=.venv/bin/python || PY=python3

echo "==> Ollama"
curl -s --max-time 2 http://localhost:11434/api/tags >/dev/null 2>&1 \
  && echo "    OK" || echo "    не запущен — ассистент не будет работать (ollama serve)"

echo "==> FLiTo"
if curl -s --max-time 2 http://127.0.0.1:8001/models >/dev/null 2>&1; then
  echo "    OK"
  export FLITO_URL="http://127.0.0.1:8001"
else
  echo "    не запущен (опционально: bash scripts/setup-flito.sh)"
fi

echo "==> Сборки"
[ -f frontend/dist/index.html ] || (cd frontend && npm install && npm run build)
[ -f mcp/dist/index.js ] || (cd mcp && npm install && npm run build)

echo "==> Запуск: http://localhost:$PORT"
( sleep 3; xdg-open "http://localhost:$PORT" 2>/dev/null || open "http://localhost:$PORT" 2>/dev/null || true ) &
exec "$PY" -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
