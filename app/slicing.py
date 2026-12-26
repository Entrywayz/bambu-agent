import asyncio
import tempfile
import zipfile
from pathlib import Path

from fastapi import HTTPException

from . import config


async def prepare(source: Path, *, profiles: Path | None = None, keep_project: bool = False) -> Path:
    ext = source.suffix.lower()
    if ext == ".gcode" and keep_project:
        raise HTTPException(422, "Для выбора слота AMS нужен проект 3MF или деталь из редактора")
    if ext == ".gcode":
        return source
    output = source.with_name(source.stem + ".gcode")
    if ext == ".3mf":
        try:
            with zipfile.ZipFile(source) as archive:
                plates = [p for p in archive.infolist()
                          if p.filename.lower().endswith(".gcode")]
                if len(plates) > 1:
                    raise HTTPException(422, "Выберите один стол в слайсере")
                if plates:
                    if not 0 < plates[0].file_size <= 512 * 1024**2:
                        raise HTTPException(422, "Недопустимый размер G-code")
                    if keep_project:
                        check_plate(plates[0])
                        return source
                    output.write_bytes(archive.read(plates[0]))
                    return output
        except zipfile.BadZipFile as exc:
            raise HTTPException(422, "Повреждённый 3MF") from exc

    profiles = profiles or config.DATA_DIR / "orca"
    args = []
    if ext == ".stl":
        machine, process_profile, filament = [
            profiles / f"{name}.json" for name in ("machine", "process", "filament")
        ]
        if not all(p.is_file() for p in (machine, process_profile, filament)):
            raise HTTPException(409, "Нужны профили OrcaSlicer в data/orca (machine.json, process.json, filament.json)")
        args = ["--load-settings", f"{machine};{process_profile}", "--load-filaments", str(filament)]
    sliced = source.with_name(source.stem + "_sliced.3mf")
    with tempfile.TemporaryDirectory() as work:
        process = await asyncio.create_subprocess_exec(
            "xvfb-run", "-a", "/opt/orca/AppRun", *args,
            "--slice", "0", "--export-3mf", str(sliced), str(source),
            cwd=work, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
            start_new_session=True,
        )
        try:
            _, errors = await asyncio.wait_for(process.communicate(), 600)
        except (TimeoutError, asyncio.CancelledError) as exc:
            import os
            import signal
            os.killpg(process.pid, signal.SIGKILL)
            await process.wait()
            if isinstance(exc, asyncio.CancelledError):
                raise
            raise HTTPException(504, "Нарезка заняла больше 10 минут") from exc
        if process.returncode or not sliced.exists() or not sliced.stat().st_size:
            raise HTTPException(422, "Ошибка нарезки " + errors.decode(errors="replace")[-500:])
    with zipfile.ZipFile(sliced) as archive:
        plates = [p for p in archive.infolist() if p.filename.lower().endswith(".gcode")]
        if len(plates) != 1 or not 0 < plates[0].file_size <= 512 * 1024**2:
            raise HTTPException(422, "OrcaSlicer должен вернуть один стол с G-code")
        if keep_project:
            check_plate(plates[0])
            return sliced
        output.write_bytes(archive.read(plates[0]))
    return output


def check_plate(plate):
    if plate.filename != "Metadata/plate_1.gcode":
        raise HTTPException(422, "Для AMS требуется проект с одним столом №1")
