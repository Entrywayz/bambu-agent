import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # fastapi-project/
UPLOAD_DIR = BASE_DIR / "uploads"

# --- Ollama ---
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3.5:9b")

# --- Bambu Lab MCP server (Node, stdio) ---
BAMBU_MCP_DIR = os.getenv(
    "BAMBU_MCP_DIR", str(BASE_DIR / "mcp")
)
BAMBU_MCP_JS = os.getenv(
    "BAMBU_MCP_JS", str(Path(BAMBU_MCP_DIR) / "dist" / "index.js")
)

# --- FLiTo (optional external image->3D service) ---
FLITO_URL = os.getenv("FLITO_URL", "")


def load_printer_credentials() -> dict:
    """Принтер берём из ~/.bambu-mcp/credentials.json (создаётся setup-ом bambu-mcp)."""
    path = Path.home() / ".bambu-mcp" / "credentials.json"
    if path.exists():
        try:
            printer = json.loads(path.read_text(encoding="utf-8")).get(
                "printer", {}
            )
            return {
                "host": printer.get("host", ""),
                "device_id": printer.get("deviceId", ""),
                "access_code": printer.get("accessCode", ""),
            }
        except (json.JSONDecodeError, OSError):
            pass
    return {"host": "", "device_id": "", "access_code": ""}


PRINTER = load_printer_credentials()
