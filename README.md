# bambu-agent

Веб-панель для управления 3D-принтером **Bambu Lab** с LLM-ассистентом.
Объединяет FastAPI, LangChain, Ollama (локальная модель `qwen3.5:9b` на GPU),
MCP-сервер `bambu-mcp` (MQTT/FTPS) и фронтенд на React + OpenUI.

## Возможности

- **Живой статус принтера** — температуры сопла/стола/камеры, прогресс, слой, Wi-Fi, остаток времени.
- **Управление печатью** — пауза / возобновление / стоп, скорость, таймлапс.
- **Печать** — загрузка `.gcode/.3mf/.stl` или печать файла с SD-карты; выбор филамента по цвету (слот AMS), тип стола, нарезка `.3mf` через OrcaSlicer (на хосте).
- **Филамент (AMS)** — слоты с цветом, типом и остатком.
- **Индикатор GPU/CPU** — показывает, где исполняется модель (по Ollama `/api/ps`, `size_vram`).
- **Ассистент** — чат на естественном языке через LangChain + Ollama + MCP-инструменты.
- **FLiTo** — прокси «картинка → 3D» к внешнему сервису [Apple FLiTo](https://github.com/apple-aiml-research/ml-flito) (`.ply`/`.spz`).

## Архитектура

```
браузер (React + OpenUI)
   │
   ▼
FastAPI (app/)
   ├── /api/printer/*   ──► bambu-mcp (Node, stdio) ──► принтер (MQTT / FTPS)
   ├── /api/agent/chat  ──► LangChain agent (qwen3.5:9b) + MCP-инструменты
   ├── /api/ollama/ps   ──► Ollama (GPU/CPU)
   └── /api/flito/*     ──► внешний FLiTo-сервис (опционально)
```

Каталог `mcp/` — вендоренная копия [schwarztim/bambu-mcp](https://github.com/schwarztim/bambu-mcp)
(MIT) с локальными правками (нарезка через OrcaSlicer Flatpak).

## Быстрый старт (одной кнопкой)

**Linux (хост):**

```bash
bash start.sh          # Ollama + FLiTo (если запущены) + панель → открывает браузер
```

**Windows (Docker Desktop + WSL2 + GPU):**

```bash
start.bat             # поднимает Ollama + FLiTo + панель одним кликом
```

Windows-режим требует: [Docker Desktop](https://www.docker.com/products/docker-desktop/),
включённый WSL2 и [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)
(проброс GPU). FLiTo в Docker собирается долго (~30 мин) и качает ~8 ГБ.

## Быстрый запуск (Docker)

```bash
docker compose up -d --build
# панель: http://localhost:8000
# всё на GPU (Ollama + FLiTo): docker compose --profile gpu up -d --build
```

Логи:

```bash
docker compose logs -f bambu-agent
```

### GPU

LLM исполняется в **Ollama**, который по умолчанию берётся с хоста (там уже GPU):

```yaml
OLLAMA_BASE_URL: http://host.docker.internal:11434
```

Если нужен **Ollama внутри Docker с GPU** (нужен [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)):

```bash
docker compose --profile gpu up -d
# и в .env: OLLAMA_BASE_URL=http://ollama:11434
```

GPU требуется только Ollama (и FLiTo при локальном запуске); сам бэкенд GPU не использует.

### Логи

В `docker-compose.yml` включена ротация (json-file, `max-size: 10m`, `max-file: 3`) —
диск не забивается. Приложение пишет в stdout/stderr, всё видно через `docker compose logs`.

## Локальный запуск (без Docker)

Требуется: Python 3.11+, Node.js 18+, Ollama (с моделью `qwen3.5:9b`), принтер в той же сети.

```bash
cd fastapi-project
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

cd mcp && npm install && npm run build && cd ..   # собрать MCP
cd frontend && npm install && npm run build && cd ..  # собрать фронтенд

# учётки принтера
mkdir -p ~/.bambu-mcp
cat > ~/.bambu-mcp/credentials.json <<'EOF'
{"printer":{"host":"192.168.1.100","deviceId":"...","accessCode":"..."}}
EOF

uvicorn app.main:app --reload
```

Откройте http://127.0.0.1:8000.

## Конфигурация (env)

| Переменная | По умолчанию | Описание |
|-----------|--------------|----------|
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Адрес Ollama |
| `OLLAMA_MODEL` | `qwen3.5:9b` | Модель LLM |
| `BAMBU_MCP_DIR` | `./mcp` | Путь к MCP-серверу |
| `FLITO_URL` | — | Адрес демо FLiTo (для image→3D) |

Учётки принтера читаются из `~/.bambu-mcp/credentials.json`:
`{"printer":{"host":"IP","deviceId":"SERIAL","accessCode":"CODE"}}`.

## Эндпоинты

| Метод | Путь | Описание |
|-------|------|----------|
| GET | `/` | Веб-панель |
| GET | `/api/printer/status` | Кэшированный статус |
| GET | `/api/printer/filament` | Филамент AMS (с авто-refresh) |
| GET | `/api/printer/version` | Версия прошивки |
| POST | `/api/printer/upload` | Загрузка файла на SD |
| POST | `/api/printer/print` | Печать (file, ams_mapping, bed_type, timelapse) |
| POST | `/api/printer/pause` / `resume` / `stop` | Управление |
| POST | `/api/printer/speed` | Скорость (profile/speed) |
| GET | `/api/ollama/ps` | GPU/CPU-статус модели |
| POST | `/api/agent/chat` | Ассистент (LangChain + Ollama + MCP) |
| POST | `/api/flito/generate` | Картинка → 3D (требует FLITO_URL) |

## Лицензия и благодарности

- `mcp/` — [schwarztim/bambu-mcp](https://github.com/schwarztim/bambu-mcp) (MIT).
- FLiTo — [apple-aiml-research/ml-flito](https://github.com/apple-aiml-research/ml-flito).
- OpenUI — [thesysdev/openui](https://github.com/thesysdev/openui).
