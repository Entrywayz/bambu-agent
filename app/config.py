import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # fastapi-project/
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"

CONFIG_FILE = DATA_DIR / "config.json"
CREDENTIALS_FILE = Path.home() / ".bambu-mcp" / "credentials.json"

# --- Bambu Lab MCP server (Node, stdio) ---
BAMBU_MCP_DIR = os.getenv("BAMBU_MCP_DIR", str(BASE_DIR / "mcp"))
BAMBU_MCP_JS = os.getenv("BAMBU_MCP_JS", str(Path(BAMBU_MCP_DIR) / "dist" / "index.js"))

# --- Настройки (мутируемые во время работы) ---
PRINTER: dict = {"host": "", "device_id": "", "access_code": ""}
OLLAMA_BASE_URL: str = "http://localhost:11434"
OLLAMA_MODEL: str = "qwen3.5:9b"
FLITO_URL: str = ""


def _read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return {}


def load_settings() -> dict:
    """Загрузить настройки: config.json > credentials.json > env > дефолты."""
    global PRINTER, OLLAMA_BASE_URL, OLLAMA_MODEL, FLITO_URL

    settings = {
        "printer": {"host": "", "device_id": "", "access_code": ""},
        "ollama_base_url": os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
        "ollama_model": os.getenv("OLLAMA_MODEL", "qwen3.5:9b"),
        "flito_url": os.getenv("FLITO_URL", ""),
    }

    # принтер: сначала credentials.json (его читает Node MCP), затем config.json
    creds_printer = _read_json(CREDENTIALS_FILE).get("printer", {})
    if creds_printer:
        settings["printer"] = {
            "host": creds_printer.get("host", ""),
            "device_id": creds_printer.get("deviceId", ""),
            "access_code": creds_printer.get("accessCode", ""),
        }

    cfg = _read_json(CONFIG_FILE)
    if cfg.get("printer"):
        settings["printer"].update(cfg["printer"])
    for k in ("ollama_base_url", "ollama_model", "flito_url"):
        if cfg.get(k):
            settings[k] = cfg[k]

    PRINTER = settings["printer"]
    OLLAMA_BASE_URL = settings["ollama_base_url"]
    OLLAMA_MODEL = settings["ollama_model"]
    FLITO_URL = settings["flito_url"]
    return settings


def save_settings(new: dict) -> dict:
    """Сохранить настройки и синхронизировать принтер в credentials.json."""
    settings = load_settings()
    if "printer" in new:
        settings["printer"].update(new["printer"])
    for k in ("ollama_base_url", "ollama_model", "flito_url"):
        if k in new:
            settings[k] = new[k]

    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_FILE.write_text(
        json.dumps(settings, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # Синхронизация принтера в credentials.json (его читает Node MCP).
    # Best-effort: в песочнице/Docker может быть read-only — основной канал это env
    # в bambu.py (StdioServerParameters env).
    try:
        p = settings["printer"]
        CREDENTIALS_FILE.parent.mkdir(parents=True, exist_ok=True)
        CREDENTIALS_FILE.write_text(
            json.dumps(
                {
                    "printer": {
                        "host": p["host"],
                        "deviceId": p["device_id"],
                        "accessCode": p["access_code"],
                    }
                },
                indent=2,
            ),
            encoding="utf-8",
        )
    except OSError:
        pass

    PRINTER = settings["printer"]
    OLLAMA_BASE_URL = settings["ollama_base_url"]
    OLLAMA_MODEL = settings["ollama_model"]
    FLITO_URL = settings["flito_url"]
    return settings


def is_configured() -> bool:
    return bool(PRINTER.get("host") and PRINTER.get("access_code") and PRINTER.get("device_id"))


# загрузка при импорте
load_settings()
