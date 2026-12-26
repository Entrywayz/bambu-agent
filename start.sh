#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p data/orca data/orca-user
if [[ -z ${ORCA_USER_DIR:-} ]]; then
  for candidate in "${XDG_CONFIG_HOME:-$HOME/.config}/OrcaSlicer/user" "$HOME/.var/app/com.orcaslicer.OrcaSlicer/config/OrcaSlicer/user"; do
    if [[ -d "$candidate" ]]; then export ORCA_USER_DIR="$candidate"; break; fi
  done
fi
export PORT=${PORT:-8000} FLITO_PORT=${FLITO_PORT:-8001}
compose=(docker compose -f docker-compose.yml)
if [[ ${1:-} == windows ]]; then
  compose+=(-f compose.windows.yml)
fi
docker info >/dev/null || { echo "Запустите Docker Engine / Docker Desktop"; exit 1; }
export ENABLE_3D=0
if [[ ${1:-} == --3d || ${2:-} == --3d ]]; then
  export ENABLE_3D=1
  mkdir -p data/generation
  MAX_JOBS=${MAX_JOBS:-$(python3 -m app.hardware)}
  export MAX_JOBS
  command -v python3 >/dev/null
  command -v nvidia-smi >/dev/null
  if command -v apt-get >/dev/null && ! dpkg -s libgl1 libopengl0 libegl1 git >/dev/null 2>&1; then
    sudo apt-get update
    sudo apt-get install -y libgl1 libopengl0 libegl1 git
  fi
  if ! curl -fs --max-time 2 "http://127.0.0.1:$FLITO_PORT/models" >/dev/null; then
    bash scripts/setup-flito.sh || echo "FLiTo недоступен. Финальная генерация независима." >&2
  fi
  nohup flock -n "$HOME/.panel-gpu-$FLITO_PORT.lock" python3 -u scripts/gpu_worker.py >>data/generation.log 2>&1 </dev/null &
fi
"${compose[@]}" up -d --build
url=http://127.0.0.1:$PORT
curl -fsS --retry 30 --retry-connrefused --retry-delay 1 "$url/api/settings" >/dev/null
echo "$url"
if [[ ${1:-} != windows ]]; then xdg-open "$url" >/dev/null 2>&1 || true; fi
