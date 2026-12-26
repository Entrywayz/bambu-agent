"""Single GPU queue shared with the host through the data volume."""
import asyncio
import os
import tempfile
from pathlib import Path

from fastapi import HTTPException

from . import config

lock = asyncio.Lock()


def enabled() -> bool:
    return os.getenv("ENABLE_3D") == "1"


async def request(kind: str, image: bytes = b"") -> bytes:
    if not enabled():
        raise HTTPException(503, "Генерация отключена. Запустите панель с --3d на ПК с GPU")
    root = config.DATA_DIR / "generation"
    root.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="job-", dir=root) as directory:
        job = Path(directory)
        # The host worker owns the queue directory, while Docker creates each job as root.
        owner = root.stat()
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            os.chown(job, owner.st_uid, owner.st_gid)
        if image:
            (job / "image").write_bytes(image)
        (job / kind).touch()
        for tick in range(3600):
            if (job / "error").exists():
                raise HTTPException(502, (job / "error").read_text(encoding="utf-8"))
            if (job / "done").exists():
                return (job / "mesh.glb").read_bytes() if kind == "final" else b""
            if tick == 30 and not (job / "running").exists():
                raise HTTPException(503, "Процесс генерации не отвечает. Проверьте data/generation.log")
            await asyncio.sleep(1)
        raise HTTPException(504, "Генерация превысила один час")
