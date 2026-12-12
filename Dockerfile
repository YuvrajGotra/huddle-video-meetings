FROM node:22-bookworm-slim AS frontend-build

WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./

ARG NEXT_PUBLIC_TURN_URL
ARG NEXT_PUBLIC_TURN_USERNAME
ARG NEXT_PUBLIC_TURN_CREDENTIAL
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_TURN_URL=${NEXT_PUBLIC_TURN_URL} \
    NEXT_PUBLIC_TURN_USERNAME=${NEXT_PUBLIC_TURN_USERNAME} \
    NEXT_PUBLIC_TURN_CREDENTIAL=${NEXT_PUBLIC_TURN_CREDENTIAL}
RUN npm run build \
    && mkdir -p public .next/standalone/public .next/standalone/.next/static \
    && cp -r public/. .next/standalone/public/ \
    && cp -r .next/static/. .next/standalone/.next/static/

FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates python3-venv supervisor \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend/app /app/backend/app
COPY --chown=www-data:www-data --from=frontend-build /build/frontend/.next/standalone /app/frontend
COPY deployment /app/deployment

ENV HUDDLE_DB_PATH=/var/lib/huddle/huddle.sqlite3 \
    HUDDLE_TRUST_LOCAL_PROXY=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production \
    PORT=10000 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

EXPOSE 10000
CMD ["/bin/sh", "/app/deployment/start.sh"]
