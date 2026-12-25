# syntax=docker/dockerfile:1

FROM node:26-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build


FROM ghcr.io/astral-sh/uv:0.14-python3.13-trixie-slim AS app
# "cpu" or "gpu": selects the matching PyTorch build.
ARG COMPUTE=cpu
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    YOLO_AUTOINSTALL=false \
    YOLO_CONFIG_DIR=/home/watchdog/.config
WORKDIR /app

RUN useradd --create-home watchdog \
    && mkdir builtin-models data models \
    && chown watchdog data

COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project --extra "$COMPUTE"

# Loading a model can run code hidden in it, so only this very file will do.
ADD --chmod=644 \
    --checksum=sha256:9b09cc8bf347f0fc8a5f7657480587f25db09b34bf33b0652110fb03a8ad4fef \
    https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt \
    builtin-models/

COPY backend/src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable --extra "$COMPUTE"

USER watchdog
# Fetch the number plate models now so the container also works offline.
RUN python -c "from fast_alpr import ALPR; \
from watchdog_app.config import Settings; \
s = Settings(); \
ALPR(detector_model=s.plate_detector, ocr_model=s.plate_ocr)"

COPY --from=frontend /frontend/dist ./static
# Which addresses can reach the container is up to the published port.
ENV WATCHDOG_STATIC_DIR=/app/static \
    WATCHDOG_LISTEN=0.0.0.0

EXPOSE 8080
VOLUME /app/data
HEALTHCHECK --interval=60s --timeout=5s --start-period=60s --start-interval=2s CMD \
    ["python", "-c", "from urllib.request import urlopen; urlopen('http://localhost:8080/api/health', timeout=4)"]
CMD ["watchdog-app"]
