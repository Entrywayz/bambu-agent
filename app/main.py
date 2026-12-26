import asyncio
import re
from uuid import uuid4
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ValidationError

from . import bambu, camera_stream, config, flito, generation, hardware, orca, slicing


@asynccontextmanager
async def lifespan(app: FastAPI):
    config.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    await bambu.bambu.start()
    try:
        yield
    finally:
        await bambu.bambu.stop()


app = FastAPI(title="Bambu Print", lifespan=lifespan)


@app.exception_handler(bambu.BambuError)
async def bambu_error_handler(request, exc: bambu.BambuError):
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.get("/api/hardware")
async def hardware_profile():
    try:
        return {"values": hardware.read(config.DATA_DIR), "defaults": hardware.DEFAULTS,
                "generation": generation.enabled()}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/hardware")
async def save_hardware(values: dict):
    try:
        return hardware.save(config.DATA_DIR, values)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get("/api/availability")
async def availability():
    """Сводная доступность моделей и сервисов (для плашки в UI)."""
    flito_status = await flito_info()

    # MCP / принтер
    mcp_connected = False
    try:
        s = await bambu.bambu.status()
        mcp_connected = isinstance(s, dict)
    except Exception:  # noqa: BLE001
        pass

    return {
        "flito": flito_status,
        "generation": generation.enabled(),
        "printer": {
            "configured": config.is_configured(),
            "host": config.PRINTER.get("host", ""),
            "mcp_connected": mcp_connected,
        },
    }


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
    if req.flito_url is not None:
        new["flito_url"] = req.flito_url
    reconnect = "printer" in new and new["printer"] != config.PRINTER
    saved = config.save_settings(new)
    if reconnect:
        await bambu.bambu.restart()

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


@app.get("/api/orca/profiles")
async def orca_profiles(refresh: bool = False):
    if refresh:
        orca.catalog.cache_clear()
    presets = await asyncio.to_thread(orca.catalog)
    return {**presets.items, "skipped": presets.skipped}


async def verify_slot(slot: int, material: str = ""):
    mapping = await bambu.bambu.filament()
    tray = next((t for t in mapping.get("trays", []) if t.get("global_slot") == slot), None)
    actual = (tray or {}).get("filament_type", "").strip().upper()
    if not actual or actual == "EMPTY":
        raise HTTPException(409, "Слот AMS пуст или недоступен. Обновите список катушек")
    if material and actual != material.strip().upper():
        raise HTTPException(409, f"В слоте AMS установлен {actual}, выбран профиль {material}")
    return actual


@app.post("/api/printer/upload")
async def upload(file: UploadFile = File(...), presets: str | None = Form(None),
                 ams_slot: int | None = Form(None, ge=0)):

    if not config.PRINTER["host"]:
        raise HTTPException(status_code=400, detail="Принтер не настроен")
    filename = _safe_filename(file.filename or "print.gcode")
    if Path(filename).suffix.lower() not in {".stl", ".3mf", ".gcode"}:
        raise HTTPException(422, "Поддерживаются STL, 3MF и G-code")
    job = config.UPLOAD_DIR / uuid4().hex
    job.mkdir(parents=True)
    source = job / filename
    with source.open("wb") as stream:
        while chunk := await file.read(1024 * 1024):
            stream.write(chunk)
    if not source.stat().st_size:
        raise HTTPException(422, "Пустой файл")
    profiles = None
    material = ""
    if source.suffix.lower() == ".stl" and presets:
        try:
            choice = orca.Selection.model_validate_json(presets)
        except ValidationError as exc:
            raise HTTPException(422, "Неверные параметры нарезки") from exc
        catalog = await asyncio.to_thread(orca.catalog)
        profiles = job / "profiles"
        profiles.mkdir()
        material = catalog.export(choice, profiles)
    if ams_slot is not None:
        material = await verify_slot(ams_slot, material)
    ready = await slicing.prepare(source, profiles=profiles, keep_project=ams_slot is not None)
    remote = f"{source.stem[:36]}_{job.name[:12]}{ready.suffix.lower()}"
    if ams_slot is not None:
        (job / "material.txt").write_text(material, encoding="utf-8")
        (job / "remote.txt").write_text(remote, encoding="utf-8")
    res = await bambu.bambu.upload(str(ready), remote)
    return {**res, "remote": remote, "sliced": source != ready}


class PrintRequest(BaseModel):
    file: str
    plate: int | None = None
    use_ams: bool | None = None
    bed_type: str | None = None
    timelapse: bool | None = None
    ams_mapping: list[int] | None = None


@app.post("/api/printer/print")
async def print_file(req: PrintRequest):
    if req.use_ams or req.ams_mapping:
        if not req.file.lower().endswith(".3mf") or not req.use_ams or len(req.ams_mapping or []) != 1:
            raise HTTPException(422, "Выберите один слот AMS и подготовленный файл 3MF")
        expected = ""
        match = re.search(r"_([0-9a-f]{12})[.]3mf$", req.file)
        if match:
            for job in config.UPLOAD_DIR.glob(match[1] + "*"):
                marker = job / "remote.txt"
                if marker.is_file() and marker.read_text(encoding="utf-8") == req.file:
                    expected = (job / "material.txt").read_text(encoding="utf-8")
                    break
        await verify_slot(req.ams_mapping[0], expected)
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
    flito_ok = False
    if config.FLITO_URL:
        try:
            async with httpx.AsyncClient(timeout=2) as client:
                response = await client.get(config.FLITO_URL.rstrip("/") + "/models")
                flito_ok = response.is_success and bool(response.json().get("model_ids"))
        except (httpx.HTTPError, ValueError):
            pass

    return {"available": flito_ok, "url": config.FLITO_URL}


@app.post("/api/flito/generate")
async def flito_generate(file: UploadFile = File(...)):
    """Картинка → 3D через внешний FLiTo-сервис."""
    try:
        async with generation.lock:
            if generation.enabled():
                await generation.request("draft")
            result = await flito.generate(await file.read(), file.filename or "image.png")
        return result
    except (httpx.HTTPError, flito.FlitoError) as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


@app.post("/api/hunyuan/generate")
async def final_shape(file: UploadFile = File(...)):
    async with generation.lock:
        data = await file.read(25 * 1024**2 + 1)
        if not data or len(data) > 25 * 1024**2:
            raise HTTPException(422, "Загрузите изображение до 25 МБ")
        mesh = await generation.request("final", data)
        return Response(mesh, media_type="model/gltf-binary")


@app.post("/api/flito/mesh")
async def flito_mesh(result_id: str, model_id: str = "a"):
    try:
        async with generation.lock:
            return await flito.mesh(result_id, model_id)
    except (httpx.HTTPError, flito.FlitoError) as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/api/flito/assets/{filename}")
async def flito_download(filename: str):
    if not config.FLITO_URL or not re.fullmatch(r"[a-zA-Z0-9._-]+[.](ply|spz|glb)", filename):
        raise HTTPException(400, "Недопустимое имя файла")
    async with httpx.AsyncClient(timeout=300) as client:
        resp = await client.get(f"{config.FLITO_URL.rstrip('/')}/assets/{filename}")
        if not resp.is_success:
            raise HTTPException(502, "Файл FLiTo недоступен")
        return Response(resp.content, media_type="application/octet-stream")


def _safe_filename(name: str) -> str:
    name = Path(name).name.replace("..", "_")
    name = re.sub(r"[^A-Za-z0-9._-]", "_", name)
    return name if len(name) <= 80 else name[:70] + Path(name).suffix[:10]


# ---------- Фронтенд (OpenUI, собранный в frontend/dist) ----------
FRONTEND_DIST = config.BASE_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
