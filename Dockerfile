# ---- Stage 1: сборка фронтенда (OpenUI) и MCP-сервера (Node) ----
FROM node:20-slim AS build
WORKDIR /src

# Фронтенд (React + OpenUI)
COPY frontend/package.json frontend/package-lock.json* frontend/
RUN cd frontend && npm install
COPY frontend/ frontend/
RUN cd frontend && npm run build

# Bambu MCP (Node, TypeScript)
COPY mcp/package.json mcp/package-lock.json* mcp/
RUN cd mcp && npm install
COPY mcp/ mcp/
RUN cd mcp && npm run build

# ---- Stage 2: runtime ----
FROM python:3.12-slim
WORKDIR /app

# Node.js + утилиты, которые использует MCP (curl — FTPS-фолбэк, unzip/zip — проверка/нарезка)
RUN apt-get update && apt-get install -y --no-install-recommends \
        nodejs curl unzip zip \
    && rm -rf /var/lib/apt/lists/*

# Python-зависимости
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Бэкенд
COPY app/ app/

# Собранные артефакты
COPY --from=build /src/frontend/dist/ frontend/dist/
COPY --from=build /src/mcp/dist/ mcp/dist/
COPY --from=build /src/mcp/node_modules/ mcp/node_modules/

RUN mkdir -p /app/uploads

EXPOSE 8000

# Логи — в stdout/stderr (Docker их собирает); см. docker-compose logging
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
