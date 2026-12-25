# FLiTo на RTX 4060 — инструкция

> **Статус (обновлено):** на хосте драйвер работает — `nvidia-smi` показывает
> RTX 4060 (620.85.02, CUDA UMD 13.5), GPU в состоянии `active`.
> **НО** песочница агента не пробрасывает устройство: `/dev/nvidia*` пуст,
> `/sys` read-only, `sudo` запрещён (no-new-privileges). Поэтому GPU недоступен
> из агента — это изоляция устройств песочницы, а не проблема драйвера.
> Запускать FLiTo нужно **на хосте** (или в песочнице с пробросом GPU).
>
> **Проброс GPU в песочницу/контейнер** (если нужно, чтобы агент видел карту):
>
> ```bash
> # Docker/Podman:
> --gpus all
> # или явно:
> --device /dev/nvidia0 --device /dev/nvidiactl \
> --device /dev/nvidia-modeset --device /dev/nvidia-uvm
> ```
>
> **VRAM:** 8 ГБ, из которых `ollama` (llama-server) уже занимает ~6.3 ГБ.
> Перед запуском FLiTo остановите Ollama или выгрузите модель, иначе 1-step
> модели (≈4.1 ГБ + декодеры) может не хватить памяти.

## 1. Разбудить GPU и проверить драйвер (от root)

```bash
# включить runtime PM карты
echo on | sudo tee /sys/bus/pci/devices/0000:01:00.0/power/control

# создать device-ноды и проверить
sudo nvidia-modprobe -u -c 0
nvidia-smi        # должно показать GeForce RTX 4060, ~8 ГБ
```

Если не помогло — перезагрузить (`reboot`) или в BIOS/NVIDIA Settings включить
режим дискретной/гибридной графики. Проверка CUDA-совместимости драйвера:

```bash
nvidia-smi | grep -i "CUDA Version"   # нужно >= 12.8 (R570+); R620 = CUDA 12.8+
```

## 2. Установить pixi (менеджер окружения FLiTo)

```bash
curl -fsSL https://pixi.sh/install.sh | bash
~/.pixi/bin/pixi --version   # 0.82.0
```

## 3. Поставить FLiTo (demo-only, с учётом 8.9)

FLiTo по умолчанию собран под `8.0;9.0;10.0` (A100/H100/B200). Для 4060 нужно
добавить **8.9** (Ada Lovelace) в `TORCH_CUDA_ARCH_LIST` в `pyproject.toml` ДО сборки:

```bash
git clone --recurse-submodules --single-branch https://github.com/apple-aiml-research/ml-flito.git
cd ml-flito

# добавить 8.9 в список compute capability
sed -i 's/"8.0;9.0;10.0"/"8.0;8.9;9.0;10.0"/' pyproject.toml
# или вручную: TORCH_CUDA_ARCH_LIST="8.0;8.9;9.0;10.0"

# demo-only окружение (примерно 25+ минут, ~8 ГБ загрузок)
PIXI_ENV=infer bash env/setup.sh

# запустить демо
pixi run -e infer python demos/flito/fastapi_flito_demo.py --port 8001
```

## 4. Подключить к панели

```bash
FLITO_URL=http://127.0.0.1:8001 uvicorn app.main:app --reload
```

Демо FLiTo отдаёт `.spz` / `.ply` (3D Gaussians) и `.glb` (SDF mesh) — их можно
скачать и загрузить в слайсер/на принтер.

## Важные оговорки

- **VRAM**: 4060 = 8 ГБ; генератор FLiTo 1-step ≈ 4.1 ГБ, плюс tokenizer, DINOv2,
  background-removal и прочее (~8 ГБ загрузок, часть держится в VRAM). 1-step
  скорее всего поместится, 4-step / PBR-mesh — на грани.
- **8.9 не тестировался** авторами (README: «untested» для новых архитектур).
  Возможны ошибки компиляции CUDA-расширений — тогда править `pyproject.toml`.
- **VRAM/память**: на машине 14 ГБ RAM — сборка (`MAX_JOBS`) может упираться;
  если OOM: `MAX_JOBS=4 bash env/setup.sh`.
