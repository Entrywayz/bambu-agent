"""Host process. Only fixed commands, no shell arguments from uploaded content."""
import os
import signal
import subprocess
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
QUEUE = ROOT / "data/generation"
PORT = int(os.getenv("FLITO_PORT", "8001"))
draft = None


def ready():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/models", timeout=2) as response:
            return response.status == 200
    except OSError:
        return False


def stop_draft():
    global draft
    if draft is not None and draft.poll() is None:
        os.killpg(draft.pid, signal.SIGTERM)
        try:
            draft.wait(30)
        except subprocess.TimeoutExpired:
            os.killpg(draft.pid, signal.SIGKILL)
            draft.wait()
    draft = None


def process(job, kind):
    global draft
    if kind == "final":
        stop_draft()
        if ready():
            raise RuntimeError("Закройте отдельно запущенный FLiTo перед финальной генерацией")
        subprocess.run(["bash", "scripts/run-hunyuan.sh", str(job)], cwd=ROOT, check=True)
        if (job / "mesh.glb").stat().st_size < 12:
            raise RuntimeError("Пустой GLB")
        return
    if ready():
        return
    if draft is None or draft.poll() is not None:
        draft = subprocess.Popen(["bash", "scripts/start-flito.sh"], cwd=ROOT, start_new_session=True)
    for _ in range(900):
        if ready():
            return
        if draft.poll() is not None:
            break
        time.sleep(1)
    stop_draft()
    raise RuntimeError("FLiTo не запустился")


def main():
    QUEUE.mkdir(parents=True, exist_ok=True)
    while True:
        for job in QUEUE.glob("job-*"):
            if job.is_symlink() or not job.is_dir():
                continue
            for kind in ("draft", "final"):
                try:
                    (job / kind).rename(job / "running")
                except FileNotFoundError:
                    continue
                try:
                    process(job, kind)
                    (job / "done").touch()
                except Exception as exc:
                    print(exc, flush=True)
                    if job.exists():
                        tmp = job / "failed"
                        tmp.write_text(f"Ошибка генерации ({kind}). Проверьте data/generation.log", encoding="utf-8")
                        tmp.rename(job / "error")
        time.sleep(0.5)


if __name__ == "__main__":
    try:
        main()
    finally:
        stop_draft()
