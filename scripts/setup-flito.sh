#!/usr/bin/env bash
# Развёртывание FLiTo (image->3D) на Linux с NVIDIA GPU.
# RTX 4060 = Ada Lovelace, compute capability 8.9 — скрипт добавляет её в сборку.
#
# Требует: NVIDIA-драйвер с CUDA >= 12.8 (nvidia-smi работает), curl, git.
# Перед запуском освободи VRAM: останови Ollama (карта 8 ГБ).
set -euo pipefail

PORT="${FLITO_PORT:-8001}"
CHECKPOINT="${FLITO_CHECKPOINT:-flito_1step}"
ARCH="${FLITO_CUDA_ARCH:-8.0;8.9;9.0;10.0}"

echo "==> 1/5 Установка pixi (если нет)"
if ! command -v "$HOME/.pixi/bin/pixi" >/dev/null 2>&1; then
  curl -fsSL https://pixi.sh/install.sh | bash
fi
export PATH="$HOME/.pixi/bin:$PATH"

echo "==> 2/5 Клонирование ml-flito"
if [ ! -d ml-flito ]; then
  git clone --recurse-submodules --single-branch https://github.com/apple-aiml-research/ml-flito.git
fi
cd ml-flito

echo "==> 3/5 Патч TORCH_CUDA_ARCH_LIST ($ARCH)"
if grep -q 'TORCH_CUDA_ARCH_LIST' pyproject.toml; then
  sed -i -E "s/TORCH_CUDA_ARCH_LIST=\"[^\"]*\"/TORCH_CUDA_ARCH_LIST=\"$ARCH\"/" pyproject.toml
fi

echo "==> 4/5 Сборка demo-окружения (~25 мин, ~8 ГБ загрузок)"
PIXI_ENV=infer bash env/setup.sh

echo "==> 5/5 Запуск демо на порту $PORT"
echo ""
echo "Готово. В панели bambu-agent укажи:"
echo "  ⚙ Настройки -> FLiTo URL -> http://127.0.0.1:$PORT"
echo ""
pixi run -e infer python demos/flito/fastapi_flito_demo.py --port "$PORT" --checkpoint_url "$CHECKPOINT"
