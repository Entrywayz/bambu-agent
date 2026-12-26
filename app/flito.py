import json

import httpx

from . import config


class FlitoError(RuntimeError):
    """Ошибка генерации во FLiTo."""


async def generate(image_bytes: bytes, filename: str) -> dict:
    """Картинка → 3D через внешний FLiTo-сервис.

    Проксирует штатный поток демо FLiTo:
      1. GET /models          — дефолтные параметры сэмплинга.
      2. POST /preprocess     — загрузка картинки → preprocess_id.
      3. POST /generate-stream — SSE-генерация → событие "complete" с .ply/.spz.
    """
    if not config.FLITO_URL:
        raise FlitoError(
            "FLiTo не настроен: задайте FLITO_URL (адрес запущенного демо FLiTo)."
        )

    base = config.FLITO_URL.rstrip("/")

    async with httpx.AsyncClient(base_url=base, timeout=600.0) as client:
        # 1. модели и дефолты сэмплинга
        models_resp = await client.get("/models")
        models_resp.raise_for_status()
        models = models_resp.json()
        model_ids = (models.get("model_ids") or ["a"])[:1]
        first = (models.get("models") or [{}])[0]
        first_splat = models.get("first_splat_format", "ply")

        # 2. препроцессинг картинки
        pre = await client.post(
            "/preprocess",
            files={"image": (filename, image_bytes)},
            data={"crop": "true", "remove_bg": "true"},
        )
        pre.raise_for_status()
        preprocess_id = pre.json().get("preprocess_id")
        if not preprocess_id:
            raise FlitoError("FLiTo не вернул preprocess_id")

        # 3. генерация (SSE) с дефолтными параметрами каждой модели
        sampling_steps = {m: first.get("default_sampling_steps", 20) for m in model_ids}
        cfg_scale = {m: first.get("default_cfg_scale", 3.0) for m in model_ids}
        inference_mode = {m: first.get("default_inference_mode", "flow_matching") for m in model_ids}
        ode_method = {m: first.get("default_ode_sampling_method", "heun") for m in model_ids}

        gen = await client.post(
            "/generate-stream",
            data={
                "preprocess_id": preprocess_id,
                "sampling_steps_by_model": json.dumps(sampling_steps),
                "cfg_scale_by_model": json.dumps(cfg_scale),
                "inference_mode_by_model": json.dumps(inference_mode),
                "ode_sampling_method_by_model": json.dumps(ode_method),
                "model_ids": ",".join(model_ids),
                "compress_spz": "false",
            },
        )
        gen.raise_for_status()

        complete = None
        for raw in gen.text.splitlines():
            line = raw.strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if not payload:
                continue
            try:
                ev = json.loads(payload)
            except json.JSONDecodeError:
                continue
            if ev.get("type") == "complete":
                complete = ev
            elif ev.get("type") == "error":
                raise FlitoError(f"FLiTo: {ev.get('message', 'ошибка генерации')}")

        if not complete:
            raise FlitoError("FLiTo не вернул результат (нет события complete)")

        # абсолютные URL ассетов
        for key in ("ply_url", "spz_url"):
            rel = complete.get(key)
            if rel:
                complete[f"{key}_abs"] = f"/api/flito/assets/{rel.split('/')[-1]}"
        complete["first_splat_format"] = first_splat
        return complete


async def mesh(result_id: str, model_id: str) -> dict:
    async with httpx.AsyncClient(base_url=config.FLITO_URL, timeout=600) as client:
        response = await client.post("/decode-sdf-mesh-stream", data={
            "result_id": result_id, "model_id": model_id, "colour": "none",
        })
        response.raise_for_status()
        for line in response.text.splitlines():
            if not line.startswith("data:"):
                continue
            event = json.loads(line[5:])
            if event.get("type") == "complete":
                return {"url": "/api/flito/assets/" + event["glb_filename"]}
            if event.get("type") == "error":
                raise FlitoError(event.get("message", "Ошибка SDF"))
        raise FlitoError("FLiTo не вернул сетку")
