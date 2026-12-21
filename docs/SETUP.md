# SETUP — Guía completa de configuración y despliegue

Esta guía cubre todo lo necesario para levantar Aglaia en los tres modos:
**desarrollo local**, **producción** (node/Docker) y **app de escritorio
Electron** (ver [ELECTRON-DESKTOP.md](ELECTRON-DESKTOP.md) para el modo
empaquetado comercial, donde los secretos van en la bóveda `safeStorage`
en lugar de `.env`).

## 1. Requisitos

| Requisito | Versión | Motivo |
| --- | --- | --- |
| Node.js | **≥ 22.5** | `src/db.ts` usa `node:sqlite` (`DatabaseSync`), incluido en Node 22+ |
| npm | ≥ 10 | lockfile reproducible (`npm ci`) |
| Gemini API key | — | Google AI Studio → "Get API key" (solo si usás el proveedor nube) |
| llama-server | opcional | binario de [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) en `./bin/` para el motor local |

## 2. Instalación y arranque

```bash
git clone https://github.com/jacxas/Aglaia.git
cd Aglaia
npm install

# Windows (CMD/PowerShell): copy .env.example .env   (o: Copy-Item .env.example .env)
cp .env.example .env      # y editá los valores (sección 3) — ¡la GEMINI_API_KEY viaja comentada a propósito!

npm run dev               # desarrollo (Vite middleware) → http://localhost:3001
```

Producción:

```bash
npm run build             # vite build + esbuild → dist/ + dist/server.cjs
npm start                 # node dist/server.cjs → http://localhost:3001
```

Docker:

```bash
# 1. binario llama-server en ./bin/  (o volumen vacío si solo usás Gemini)
# 2. cp .env.example .env  y configurar
docker compose up -d      # → http://localhost:3001
```

## 3. Variables de entorno (`.env`)

### 3.1 Mínimo recomendado (4 claves)

```bash
# Motor de inteligencia (Google AI Studio → API key)
GEMINI_API_KEY="AIza..."

# Protege /api/** (pantalla de desbloqueo + Bearer). Bloqueador P0.
# Si la omitís, el modo abierto solo binda a 127.0.0.1 (local).
AGLAIA_API_KEY="mi-clave-secreta"

# Sello del Creador: reconocimiento nobiliario, auto-ejecución hasta riesgo
# medio y dominio /api/creator/**. Si la omitís, AGLAIA_API_KEY identifica
# al Creador (operador único).
AGLAIA_CREATOR_KEY="sello-del-creador"

# Trato que Aglaia te da en la consola y en Telegram (opcional pero digno)
AGLAIA_CREATOR_NAME="su Excelencia"
```

### 3.2 Telegram (puente `@Aglaiaaibot`)

```bash
# 1. Hablá con @BotFather → /newbot → guardá el token:
TELEGRAM_BOT_TOKEN="123456:ABC..."

# 2. Mandale un mensaje a tu bot y obtené tu chat_id:
#    https://api.telegram.org/bot<TOKEN>/getUpdates → result[].message.chat.id
AGLAIA_CREATOR_CHAT_ID="123456789"

# 3. Whitelist: sin ella el bot responde a CUALQUIER chat (consume tu cuota).
AGLAIA_TELEGRAM_ALLOWED_CHATS="123456789,987654321"
AGLAIA_TELEGRAM_WHITELIST="1"        # 1 = solo chats autorizados reciben respuesta
```

Verificación: `curl http://localhost:3001/api/telegram/status` debe devolver
`{"enabled":true,...}` y el comando `/poder` en tu chat debe confirmar las
prerrogativas del Creador.

### 3.3 Motor local (modo 100 % autónomo, sin nube)

```bash
LOCAL_ENGINE_PORT=8080                # puerto del llama-server interno
LOCAL_ENGINE_BIN=llama-server         # o ruta absoluta al binario
LOCAL_ENGINE_CTX=4096                 # tamaño de contexto
MODELS_DIR=./models                   # donde viven los .gguf
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://127.0.0.1:8080/v1
LLM_API_KEY=not-needed
LLM_MODEL=local-model

# Descarga guiada de modelos (Hugging Face / R2 / GitHub Releases)
MODEL_MANIFEST_URL=https://tu-storage.com/manifest.json
HF_TOKEN=""                           # solo si el repo de modelos es privado
```

### 3.4 Proveedores alternativos (BYOK)

```bash
# Cualquier endpoint OpenAI-compatible: Ollama, LM Studio, OpenRouter, vLLM…
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=dolphin-llama3
LLM_EMBEDDING_MODEL=nomic-embed-text
```

### 3.5 Opt-ins de hardening (todos apagados por defecto)

| Variable | Efecto al activarla |
| --- | --- |
| `AGLAIA_REAL_HANDLERS=1` | handlers fs/terminal reales, sandboxeados a `AGLAIA_WORKSPACE_DIR` |
| `AGLAIA_ENABLE_HEALERS=1` | autoheal/codeheal (escriben el repo con backup; solo desarrollo) |
| `AGLAIA_AUTOAPPROVE_HIGH_RISK=1` | auto-aprueba riesgo ALTO sin confirmación humana |
| `AGLAIA_CREATOR_UNRESTRICTED=1` | eleva la auto-ejecución del Creador a CRITICAL |
| `AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS=1` | permite hosts privados en descargas (SSRF guard off) |
| `AGLAIA_ALLOW_ANY_MODEL_PATH=1` | acepta modelos fuera de `MODELS_DIR` en /api/engine/start |
| `AGLAIA_HEALERS_AUTOAPPROVE=1` | aprueba parches sin Telegram (solo sin bot configurado) |

### 3.6 Rutas y red

| Variable | Default | Uso |
| --- | --- | --- |
| `AGLAIA_HOST` | `0.0.0.0` con API key, si no `127.0.0.1` | bind del servidor |
| `PORT` | `3001` | puerto HTTP |
| `AGLAIA_DB_DIR` | cwd | directorio de `aglaia_data.db` (Docker monta `/app/data`) |
| `AGLAIA_WORKSPACE_DIR` | `./aglaia-workspace` | sandbox fs/terminal |
| `AGLAIA_TRUST_PROXY=1` | off | solo detrás de nginx/traefik (X-Forwarded-*) |

## 4. Verificación post-setup (checklist)

1. `npm run lint && npm test` → tsc limpio y **207 tests** en verde.
2. `npm run build && npm start` → consola en `http://localhost:3001`.
3. Con `AGLAIA_API_KEY`: la web pide desbloqueo; al presentarlo ves la UI completa.
4. Con `AGLAIA_CREATOR_KEY`: el **Sello del Creador** (corona dorada) aparece en la UI.
5. `/api/telegram/status` → `"enabled":true` y el bot responde con trato nobiliario.
6. `/api/engine/status` → `"binPath"` apunta a tu binario y `"binaryExists":true`.

## 5. Problemas frecuentes

| Síntoma | Causa | Solución |
| --- | --- | --- |
| `node:sqlite` not found | Node < 22.5 | actualizá Node (verificá con `node -v`) |
| `configured: true` pero el chat falla con `API key not valid` / `fetch failed` | **placeholder sin editar en `.env`** (`GEMINI_API_KEY="MY_GEMINI_API_KEY"`) | poné tu clave real de AI Studio en `.env` (desde el PR de setup los placeholders van comentados — si tu `.env` es de antes, corregilo a mano) |
| Abre `localhost:3000` y no carga nada | la guía vieja decía 3000 | **el puerto es 3001** (dev y producción) |
| `'cp' is not recognized` en Windows | Windows no trae `cp` | usá `copy .env.example .env` |
| `GEMINI_API_KEY environment variable is not defined` | no hay clave en `.env` (o el `.env` no existe) | creá `.env` desde `.env.example` y descomentá/definí tu clave |
| Primera vez de `npm run electron:dist` tarda mucho | electron-builder descarga Electron/NSIS (~100 MB) | esperá; los siguientes builds usan caché |
| El bot responde a desconocidos | falta whitelist | `AGLAIA_TELEGRAM_ALLOWED_CHATS` + `WHITELIST=1` |
| `binaryExists:false` | falta el binario | colocá `llama-server` en `./bin/` y chmod +x |
| Descarga de modelo rechazada | SSRF guard | solo hosts públicos, o `AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS=1` en lab |
| Bind no accesible desde otra máquina | default `127.0.0.1` sin API key | definí `AGLAIA_API_KEY` (bind 0.0.0.0 protegido) o `AGLAIA_HOST` |
| `POST /api/autoheal/scan` → 403 | healers deshabilitados por diseño | `AGLAIA_ENABLE_HEALERS=1` (y `AGLAIA_API_KEY` definida) |
