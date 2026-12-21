# Dockerfile para Aglaia — motor local 100 % autónomo, sin Ollama, sin APIs externas
# Construye el frontend con Vite y empaqueta server.ts con esbuild.
# El binario llama-server debe estar en ./bin/ (se monta por volumen o se copia al construir).

FROM node:22-alpine AS base
WORKDIR /app

# Fix 2026-12-20: sqlite3 fue eliminado de las dependencias (db.ts usa
# node:sqlite, incluido en Node 22+), así que ya no se necesitan
# python3/make/g++ para compilar módulos nativos.
RUN apk add --no-cache curl ca-certificates

# Instalar dependencias de Node (npm ci usa el lockfile — reproducible)
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Copiar código fuente
COPY . .

# Construir frontend + servidor
RUN npm run build

# Puerto expuesto (Express + Vite dev en desarrollo; solo Express en producción)
ENV PORT=3001
ENV NODE_ENV=production
EXPOSE 3001
# Hardening 2026-12-21: en contenedor el bind debe ser 0.0.0.0 para que el
# mapeo de puertos funcione (el default del server sin AGLAIA_API_KEY ahora
# es 127.0.0.1, pensado para modo local privado fuera de contenedores).
ENV AGLAIA_HOST=0.0.0.0

# Variables por defecto para motor local (se sobreescriben con -e o .env en runtime)
ENV LOCAL_ENGINE_PORT=8080
ENV LOCAL_ENGINE_BIN=llama-server
ENV LOCAL_ENGINE_CTX=4096
ENV MODELS_DIR=/app/models
ENV LLM_PROVIDER=openai-compatible
ENV LLM_BASE_URL=http://127.0.0.1:8080/v1
ENV LLM_API_KEY=not-needed
ENV LLM_MODEL=local-model

# Carpeta para modelos descargados (volumen recomendado)
VOLUME ["/app/models", "/app/bin"]

# Comando por defecto: iniciar servidor Express
CMD ["node", "dist/server.cjs"]
