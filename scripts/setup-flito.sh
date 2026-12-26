#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.pixi/bin:$PATH"
dir=${FLITO_DIR:-$HOME/ml-flito}
arch=${FLITO_CUDA_ARCH:-$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader | head -1)}
[[ "$arch" =~ ^[0-9]+\.[0-9]+$ ]] || { echo "Не удалось определить CUDA arch"; exit 1; }
if [[ ! -d "$dir" ]]; then
  git clone --depth 1 --recurse-submodules https://github.com/apple-aiml-research/ml-flito.git "$dir"
fi
cd "$dir"
exec 9>.panel-build.lock
flock 9
revision="$(git rev-parse HEAD)-$arch"
if [[ ! -x .pixi/envs/infer/bin/python || $(cat .panel-built 2>/dev/null || true) != "$revision" ]] || ! command -v pixi >/dev/null; then
  git submodule update --init --recursive
  sed -Ei "s/^TORCH_CUDA_ARCH_LIST[[:space:]]*=.*/TORCH_CUDA_ARCH_LIST = \"$arch\"/" pyproject.toml
  grep -F "TORCH_CUDA_ARCH_LIST = \"$arch\"" pyproject.toml
  if command -v dnf >/dev/null; then
    sudo dnf install -y --skip-unavailable mesa-libOSMesa-devel xorg-x11-server-Xvfb mesa-libGLU libXi libXrender libXrandr libXfixes libxkbcommon libSM libXxf86vm libxcb fontconfig libxshmfence wayland-libs pulseaudio-libs libsndfile
  fi
  PIXI_ENV=infer bash env/setup.sh
  echo "$revision" > .panel-built
fi
