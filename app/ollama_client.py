import httpx

from . import config


async def chat(prompt: str, model: str = config.OLLAMA_MODEL) -> str:
    """Отправить сообщение модели и вернуть её ответ."""
    async with httpx.AsyncClient(base_url=config.OLLAMA_BASE_URL, timeout=120.0) as client:
        resp = await client.post(
            "/api/chat",
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "stream": False,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return data["message"]["content"]


async def list_models() -> list[dict]:
    """Список доступных в Ollama моделей."""
    async with httpx.AsyncClient(base_url=config.OLLAMA_BASE_URL, timeout=10.0) as client:
        resp = await client.get("/api/tags")
        resp.raise_for_status()
        return resp.json().get("models", [])


async def running_models() -> list[dict]:
    """Загруженные в память модели (Ollama /api/ps)."""
    async with httpx.AsyncClient(base_url=config.OLLAMA_BASE_URL, timeout=10.0) as client:
        resp = await client.get("/api/ps")
        resp.raise_for_status()
        return resp.json().get("models", [])


async def _warmup(model: str) -> None:
    """Загрузить модель в память короткой генерацией (1 токен)."""
    async with httpx.AsyncClient(base_url=config.OLLAMA_BASE_URL, timeout=300.0) as client:
        await client.post(
            "/api/generate",
            json={
                "model": model,
                "prompt": "hi",
                "stream": False,
                "options": {"num_predict": 1},
            },
        )


async def device_status(warmup: bool = True) -> dict:
    """Где исполняется модель: GPU или CPU (по /api/ps, size_vram)."""
    models = await running_models()
    if not models and warmup:
        try:
            await _warmup(config.OLLAMA_MODEL)
            models = await running_models()
        except Exception:  # noqa: BLE001
            pass
    out = []
    for m in models:
        size = m.get("size", 0) or 0
        vram = m.get("size_vram", 0) or 0
        out.append(
            {
                "name": m.get("name"),
                "size": size,
                "size_vram": vram,
                "gpu": vram > 0,
                "gpu_ratio": round(vram / size, 3) if size else 0.0,
            }
        )
    return {
        "loaded": bool(out),
        "gpu": any(r["gpu"] for r in out),
        "models": out,
    }
