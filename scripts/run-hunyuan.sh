#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
dir=${HUNYUAN_DIR:-$HOME/Hunyuan3D-2.1}
if ! command -v uv >/dev/null; then
  curl -fsSL https://astral.sh/uv/install.sh | sh
fi
if [[ ! -d "$dir" ]]; then
  git clone --depth 1 https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1.git "$dir"
fi
venv="$dir/.panel-env"
if [[ ! -x "$venv/bin/python" ]]; then uv venv --python 3.10 "$venv"; fi
if ! cmp -s scripts/shape-requirements.txt "$venv/panel-installed"; then
  uv pip install --python "$venv/bin/python" --index-url https://download.pytorch.org/whl/cu128 torch==2.7.1 torchvision==0.22.1
  uv pip install --python "$venv/bin/python" -r scripts/shape-requirements.txt
  cp scripts/shape-requirements.txt "$venv/panel-installed"
fi
export PYTHONPATH="$PWD:$dir/hy3dshape:$dir"
exec "$venv/bin/python" scripts/shape.py "$1"
