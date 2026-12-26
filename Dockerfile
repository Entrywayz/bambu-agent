# ---- Stage 1: сборка фронтенда (OpenUI) и MCP-сервера (Node) ----
FROM node:20-slim AS build
WORKDIR /src

# Фронтенд (React + OpenUI)
COPY frontend/package.json frontend/package-lock.json* frontend/
RUN cd frontend && npm ci
COPY frontend/ frontend/
RUN cd frontend && npm run build

# Bambu MCP (Node, TypeScript)
COPY mcp/package.json mcp/package-lock.json* mcp/
RUN cd mcp && npm ci
COPY mcp/ mcp/
RUN cd mcp && npm run build

# ---- Stage 2: runtime ----
FROM ubuntu:24.04 AS orca
ARG TARGETARCH
RUN apt-get update && apt-get install -y curl ca-certificates
RUN set -eu; case "$TARGETARCH" in \
    amd64) arch=""; sha=aea86c5739040cec064a9e39b60ed3ac2eaa9e8955d2f5a72a2dc021cb91f594 ;; \
    arm64) arch="_aarch64"; sha=e776090e702561546c2efb37f87de89622e966005c461285238417a09b072ec1 ;; \
    *) exit 1 ;; esac; \
    curl -fL --retry 3 "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.4/OrcaSlicer_Linux_AppImage_Ubuntu2404${arch}_V2.5.4.AppImage" -o orca.app; \
    echo "$sha  orca.app" | sha256sum -c -; chmod +x orca.app; ./orca.app --appimage-extract >/dev/null

FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive PATH="/opt/venv/bin:$PATH" LANG=C.UTF-8 GDK_BACKEND=x11
WORKDIR /app

# Node.js + утилиты, которые использует MCP (curl — FTPS-фолбэк, unzip/zip — проверка/нарезка)
RUN apt-get update && apt-get install -y --no-install-recommends \
        python3-venv curl ca-certificates unzip zip xvfb xauth fonts-dejavu-core \
        libwebkit2gtk-4.1-0 libglu1-mesa libgl1-mesa-dri libgl1 libgtk-3-0t64 libgstreamer-plugins-bad1.0-0 libmspack0 libwxgtk3.2-1t64 \
    && python3 -m venv /opt/venv \
    && rm -rf /var/lib/apt/lists/*

COPY --from=orca /squashfs-root /opt/orca
COPY --from=build /usr/local/bin/node /usr/local/bin/node
RUN profiles="$(find /opt/orca -type d -path '*/profiles/BBL' -print -quit)" && test -d "$profiles/machine" && ln -s "$profiles" /opt/orca-bbl
RUN chmod +x /opt/orca/libexec/orca-slicer-env && xvfb-run -a /opt/orca/AppRun --help >/tmp/orca-help 2>&1 || (cat /tmp/orca-help; exit 1)

# Python-зависимости
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Бэкенд
COPY app/ app/

# Собранные артефакты
COPY --from=build /src/frontend/dist/ frontend/dist/
COPY mcp/package.json mcp/
COPY --from=build /src/mcp/dist/ mcp/dist/
COPY --from=build /src/mcp/node_modules/ mcp/node_modules/

RUN mkdir -p /app/uploads

EXPOSE 8000

# Логи — в stdout/stderr (Docker их собирает); см. docker-compose logging
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
