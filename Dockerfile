# Dockerfile para Aglaia — motor local 100 % autónomo, sin Ollama, sin APIs externas
# Construye el frontend con Vite y empaqueta server.ts con esbuild.
# El binario llama-server debe estar en ./bin/ (se monta por volumen o se copia al construir).

FROM node:20-alpine AS base
WORKDIR /app

# Dependencias del sistema para compilar native modules (sqlite3) si es necesario
RUN apk add --no-cache python3 make g++ curl ca-certificates

# Instalar dependencias de Node (usa --ignore-scripts para evitar fallos de sqlite3 prebuild)
COPY package.json package-lock.json ./
RUN npm install --ignore-scripts

# Copiar código fuente
COPY . .

# Construir frontend + servidor
RUN npm run build

# Puerto expuesto (Express + Vite dev en desarrollo; solo Express en producción)
ENV PORT=3001
ENV NODE_ENV=production
EXPOSE 3001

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
