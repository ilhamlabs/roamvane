# Stage 1: Build static React/Vite frontend (Node.js not included at runtime)
FROM node:22-alpine AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY frontend/ ./
RUN npm run build

# Stage 2: Lean Python 3.13 runtime with OpenSSH client for optional tunnl.gg
FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ROAMVANE_DATA_DIR=/app/data \
    ROAMVANE_STATIC_DIR=/app/frontend/dist \
    ROAMVANE_PUBLIC_HOST=0.0.0.0 \
    ROAMVANE_PUBLIC_PORT=3000 \
    ROAMVANE_BROWSER_KEYS_ONLY=true \
    ROAMVANE_ADMIN_HOST=127.0.0.1 \
    ROAMVANE_ADMIN_PORT=3001

RUN apt-get update && apt-get install -y --no-install-recommends openssh-client \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 roamvane

WORKDIR /app
COPY backend/requirements-runtime.lock ./backend/
RUN pip install --no-cache-dir -r ./backend/requirements-runtime.lock
COPY backend/pyproject.toml ./backend/
COPY backend/app ./backend/app
COPY backend/migrations ./backend/migrations
RUN pip install --no-cache-dir --no-deps ./backend

COPY --from=frontend-builder /build/frontend/dist ./frontend/dist
RUN mkdir -p /app/data && chown -R roamvane:roamvane /app

USER roamvane
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3000/api/v1/health')" || exit 1

CMD ["python", "-m", "app.main"]
