# FLiTo (image->3D) demo на NVIDIA GPU — тяжёлая сборка (~30 мин + ~8 ГБ загрузок).
# НЕ тестировалось (в песочнице нет GPU). База: CUDA 12.8 devel (nvcc для CUDA-расширений).
FROM nvidia/cuda:12.8.1-cudnn-devel-ubuntu24.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl git wget ca-certificates build-essential pkg-config \
        libgl1 libglib2.0-0 libgomp1 libx11-6 libxext6 libsm6 libxrender1 \
        && rm -rf /var/lib/apt/lists/*

# pixi (менеджер окружения FLiTo)
RUN curl -fsSL https://pixi.sh/install.sh | bash
ENV PATH="/root/.pixi/bin:${PATH}"

WORKDIR /app
RUN git clone --recurse-submodules --single-branch https://github.com/apple-aiml-research/ml-flito.git .

# RTX 4060 = Ada Lovelace, compute capability 8.9
RUN sed -i 's/"8.0;9.0;10.0"/"8.0;8.9;9.0;10.0"/' pyproject.toml || true

# demo-only окружение (компилирует CUDA-расширения под 8.9)
RUN PIXI_ENV=infer MAX_JOBS=4 bash env/setup.sh

EXPOSE 8001
CMD ["pixi", "run", "-e", "infer", "python", "demos/flito/fastapi_flito_demo.py", "--port", "8001", "--checkpoint_url", "flito_1step"]
