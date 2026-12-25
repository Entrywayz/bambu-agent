import re
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import agent, bambu, camera_stream, config, flito, ollama_client


@asynccontextmanager
async def lifespan(app: FastAPI):
    config.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    await bambu.bambu.start()
    yield
    await bambu.bambu.stop()


app = FastAPI(title="FastAPI + Ollama + Bambu Lab", lifespan=lifespan)


@app.exception_handler(bambu.BambuError)
async def bambu_error_handler(request, exc: bambu.BambuError):
    return JSONResponse(status_code=502, content={"detail": str(exc)})


# ---------- Ollama ----------
class ChatRequest(BaseModel):
    message: str
    model: str | None = None


class ChatResponse(BaseModel):
    model: str
    reply: str


@app.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    model = req.model or config.OLLAMA_MODEL
    reply = await ollama_client.chat(req.message, model)
    return ChatResponse(model=model, reply=reply)


@app.get("/models")
async def models():
    return await ollama_client.list_models()


@app.get("/api/ollama/ps")
async def ollama_device():
    """Где исполняется модель: GPU или CPU (по Ollama /api/ps)."""
    return await ollama_client.device_status(warmup=True)


@app.get("/api/availability")
async def availability():
    """Сводная доступность моделей и сервисов (для плашки в UI)."""
    # Ollama
    ollama_ok = False
    installed: list = []
    device: dict | None = None
    try:
        installed = [m.get("name", "") for m in await ollama_client.list_models()]
        ollama_ok = True
    except Exception:  # noqa: BLE001
        pass
    try:
        device = await ollama_client.device_status(warmup=False)
    except Exception:  # noqa: BLE001
        pass

    # MCP / принтер
    mcp_connected = False
    try:
        s = await bambu.bambu.status()
        mcp_connected = isinstance(s, dict)
    except Exception:  # noqa: BLE001
        pass

    return {
        "ollama": {
            "ok": ollama_ok,
            "base_url": config.OLLAMA_BASE_URL,
            "model": config.OLLAMA_MODEL,
            "installed": installed,
            "loaded": device,
        },
        "flito": {"available": bool(config.FLITO_URL), "url": config.FLITO_URL},
        "printer": {
            "configured": config.is_configured(),
            "host": config.PRINTER.get("host", ""),
            "mcp_connected": mcp_connected,
        },
    }


# ---------- LangChain агент (Ollama + MCP-инструменты) ----------
class AgentRequest(BaseModel):
    message: str


@app.post("/api/agent/chat")
async def agent_chat(req: AgentRequest):
    try:
        reply = await agent.chat(req.message)
        return {"reply": reply}
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Agent error: {e}") from e


# ---------- Принтер (через Bambu MCP) ----------
@app.get("/api/printer")
async def printer_info():
    return {
        "host": config.PRINTER["host"],
        "device_id": config.PRINTER["device_id"],
        "configured": config.is_configured(),
    }


class SettingsRequest(BaseModel):
    printer: dict = {}
    ollama_base_url: str | None = None
    ollama_model: str | None = None
    flito_url: str | None = None


@app.get("/api/settings")
async def get_settings():
    s = config.load_settings()
    return {**s, "configured": config.is_configured()}


@app.post("/api/settings")
async def post_settings(req: SettingsRequest):
    new: dict = {}
    if req.printer:
        new["printer"] = {
            k: str(req.printer.get(k, "") or "") for k in ("host", "device_id", "access_code")
        }
    for k in ("ollama_base_url", "ollama_model", "flito_url"):
        v = getattr(req, k)
        if v is not None:
            new[k] = v

    saved = config.save_settings(new)

    # переподключить MCP к принтеру с новыми учётками и сбросить агента
    try:
        await bambu.bambu.restart()
    except Exception:  # noqa: BLE001
        pass
    agent.reset()

    return {**saved, "configured": config.is_configured()}


@app.get("/api/printer/status")
async def printer_status():
    return await bambu.bambu.status()


@app.get("/api/printer/version")
async def printer_version():
    return await bambu.bambu.version()


@app.get("/api/printer/filament")
async def printer_filament():
    # если в кэше нет данных AMS — запрашиваем полный pushall (троттлится)
    s = await bambu.bambu.status()
    ams = s.get("ams") if isinstance(s, dict) else None
    if not ams or not ams.get("ams"):
        try:
            await bambu.bambu.refresh_status()
        except bambu.BambuError:
            pass
    return await bambu.bambu.filament()


@app.post("/api/printer/upload")
async def upload(file: UploadFile = File(...)):
    if not config.PRINTER["host"]:
        raise HTTPException(status_code=400, detail="Принтер не настроен")
    filename = _safe_filename(file.filename or "print.gcode")
    local_path = config.UPLOAD_DIR / filename
    local_path.write_bytes(await file.read())
    res = await bambu.bambu.upload(str(local_path), filename)
    return {**res, "remote": filename, "local": str(local_path)}


class PrintRequest(BaseModel):
    file: str
    plate: int | None = None
    use_ams: bool | None = None
    bed_type: str | None = None
    timelapse: bool | None = None
    ams_mapping: list[int] | None = None


@app.post("/api/printer/print")
async def print_file(req: PrintRequest):
    return await bambu.bambu.print_file(
        req.file,
        plate=req.plate,
        use_ams=req.use_ams,
        bed_type=req.bed_type,
        timelapse=req.timelapse,
        ams_mapping=req.ams_mapping,
    )


class SpeedRequest(BaseModel):
    profile: str | None = None
    speed: int | None = None


@app.post("/api/printer/speed")
async def set_speed(req: SpeedRequest):
    return await bambu.bambu.set_speed(profile=req.profile, speed=req.speed)


class GcodeRequest(BaseModel):
    gcode: str


@app.post("/api/printer/gcode")
async def send_gcode(req: GcodeRequest):
    return await bambu.bambu.send_gcode(req.gcode)


@app.get("/api/printer/camera")
async def camera():
    out = config.UPLOAD_DIR / "snapshot.jpg"
    res = await bambu.bambu.camera(str(out))
    path = res.get("path") if isinstance(res, dict) else None
    if not path or not Path(path).exists():
        raise HTTPException(status_code=502, detail="Не удалось получить кадр с камеры")
    return FileResponse(path, media_type="image/jpeg")


@app.get("/api/printer/camera/stream")
async def camera_stream_endpoint():
    """Живой MJPEG-поток с камеры принтера."""
    if not config.PRINTER.get("host") or not config.PRINTER.get("access_code"):
        raise HTTPException(status_code=400, detail="Принтер не настроен")
    return StreamingResponse(
        camera_stream.mjpeg(config.PRINTER["host"], config.PRINTER["access_code"]),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Cache-Control": "no-cache"},
    )


@app.post("/api/printer/pause")
async def pause():
    return await bambu.bambu.pause()


@app.post("/api/printer/resume")
async def resume():
    return await bambu.bambu.resume()


@app.post("/api/printer/stop")
async def stop():
    return await bambu.bambu.stop_print()


# ---------- FLiTo (опциональный image->3D сервис) ----------
@app.get("/api/flito")
async def flito_info():
    return {"available": bool(config.FLITO_URL), "url": config.FLITO_URL}


@app.post("/api/flito/generate")
async def flito_generate(file: UploadFile = File(...)):
    """Картинка → 3D через внешний FLiTo-сервис."""
    try:
        result = await flito.generate(await file.read(), file.filename or "image.png")
        return result
    except flito.FlitoError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


@app.get("/api/flito/download")
async def flito_download(url: str):
    """Проксирует скачивание файла результата FLiTo (.ply/.spz) как attachment."""
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="Некорректный URL")
    if config.FLITO_URL and not url.startswith(config.FLITO_URL.rstrip("/")):
        raise HTTPException(status_code=400, detail="URL вне FLiTo-сервиса")
    try:
        async with httpx.AsyncClient(timeout=300.0, follow_redirects=True) as client:
            resp = await client.get(url)
            resp.raise_for_status()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Не удалось скачать файл: {e}") from e
    filename = url.rsplit("/", 1)[-1].split("?")[0] or "result.ply"
    return Response(
        content=resp.content,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _safe_filename(name: str) -> str:
    name = Path(name).name
    name = re.sub(r"[^A-Za-z0-9._-]", "_", name)
    return name[:80] or "print.gcode"


# ---------- Фронтенд (OpenUI, собранный в frontend/dist) ----------
FRONTEND_DIST = config.BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
