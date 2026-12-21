# Aglaia 🏛️

> Interfaz de IA de alta elegancia: un asistente con voz propia, herramientas reales y un motor de permisos que decide qué puede ejecutar y qué no.

Aglaia no es otro chat. Es una consola: responde con tono de conserje aristocrático, guarda notas, calcula, consulta la actualidad con Google Search y **audita cada acción** a través de su `PermissionEngine`.

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 19 · Vite 6 · Tailwind 4 · motion · d3 · Recharts |
| Backend | Express (`server.ts`) · `@google/genai` (Gemini) · OpenAI-compatible |
| Datos | SQLite (`node:sqlite`) |
| Permisos | `src/PermissionEngine.ts` — riesgo `low→critical` con decisión `allow / confirm / block` |
| Embeddings | `src/embeddingProvider.ts` — Ollama/OpenAI-compatible, Gemini `text-embedding-004`, char-frequency fallback |
| Planificación | `src/llmPlanner.ts` — LLM-backed execution planning con heuristic fallback |
| Motor local | `src/engineManager.ts` — `llama-server` embebido, sin Ollama |
| Descarga | `src/modelLoader.ts` — manifiesto + `Range` + SHA-256 + reanudación |
| Telegram | `src/telegramBridge.ts` — long-polling, memoria por `chat_id`, confirmaciones `callback_query` |
| Creador | `src/creator.ts` + `src/creatorRoutes.ts` — Sello del Creador, roles `creator/user/guest`, prerrogativas y política viva |

## Arranque rápido

```bash
git clone https://github.com/jacxas/Aglaia.git
cd Aglaia
npm install

# clave de Gemini (Google AI Studio → API key)
cp .env.example .env
#   GEMINI_API_KEY=AIza...

npm run dev
# → http://localhost:3000
```

Producción:

```bash
npm run build
npm start
```

Docker (despliegue autónomo, sin Ollama):

```bash
# 1. Colocar el binario de llama-server (de ggml-org/llama.cpp) en ./bin/
# 2. Copiar .env.example a .env y configurar
cp .env.example .env
# 3. Levantar
docker compose up -d
# → http://localhost:3001
```

App de escritorio (Electron, instalador comercial):

```bash
# 1. Colocar el binario de llama-server de la plataforma en ./bin/
# 2. Compilar cliente + servidor + proceso Electron
npm run electron:build
# 3. Probar la app de escritorio en local
npm run electron:start
# 4. Generar instaladores (.exe NSIS / .dmg / .AppImage) → release/
npm run electron:dist
```

Datos, modelos y secretos viven en `userData` del SO y las API keys se cifran
con `safeStorage` (DPAPI/Keychain/libsecret). Guía completa:
[docs/ELECTRON-DESKTOP.md](docs/ELECTRON-DESKTOP.md). Configuración de `.env`
y Telegram: [docs/SETUP.md](docs/SETUP.md).

## Qué incluye

- **Persona Aglaia**: tono cortesano, sin emojis, respuestas breves y definitivas (definida en `server.ts`, fácil de cambiar).
- **Herramientas reales**: notas persistentes (SQLite), matemática, estado interno y **búsqueda en vivo** vía Google Search.
- **PermissionEngine**: clasifica cada llamada por riesgo, detecta credenciales y comandos destructivos, y puede exigir confirmación humana antes de ejecutar.
- **Motor local embebido**: `llama-server` silencioso en segundo plano, modelo `.gguf` en disco, cero dependencia de APIs externas ni de Ollama.
- **Descarga inteligente**: manifiesto `manifest.json`, descarga por bloques (`Range`) con reanudación, verificación SHA-256, caché local.
- **Observabilidad**: `AgentAnalyticsDashboard`, `AgentLogTimeline`, `MicrokernelVisualizer`, `TaskQueuePanel` y `SqliteTableBrowser` para ver qué hizo el agente y por qué.
- **Puente Telegram**: `@Aglaiaaibot` con memoria aislada por `chat_id` y confirmaciones interactivas ✅/❌ vía `callback_query`.
- **Embeddings semánticos**: `embeddingProvider.ts` con 3 backends (OpenAI-compatible, Gemini, char-frequency offline) y caché en memoria.
- **Planificación LLM**: `llmPlanner.ts` con function-calling contra el catálogo real de herramientas, validación de pasos y fallback heurístico.
- **Handlers reales de escritorio (opt-in)**: `desktopHandlers.ts` con sandbox para `desktop.fs.read`, `desktop.fs.write`, `desktop.terminal.execute`. Activar con `AGLAIA_REAL_HANDLERS=1`.

## Estado real de cada componente

| Componente | Estado | Notas |
|---|---|---|
| `server.ts` | Real | API Express, chat, tools, engine, database |
| `src/llmProvider.ts` | Real | Gemini + OpenAI-compatible con tool-calling |
| `src/telegramBridge.ts` | Real | Long-polling, sesiones por chat_id, confirmaciones |
| `src/modelLoader.ts` | Real | Manifiesto, Range, SHA-256, caché |
| `src/engineManager.ts` | Real | llama-server embebido, inicio/parada |
| `src/PermissionEngine.ts` | Real | Árbol de decisiones, vetos, confirmaciones |
| `src/embeddingProvider.ts` | Real | 3 backends, fallback char-frequency |
| `src/llmPlanner.ts` | Real | Planner con function-calling, fallback heurístico |
| `src/orbiterKernelExtensions.ts` | Real | Augmentación idempotente de MemoryAgent/ReasonerEngine |
| `src/desktopHandlers.ts` | Real | Sandbox para fs/terminal, opt-in vía env |
| `src/components/LocalEnginePanel.tsx` | Real | Panel de control del motor local en UI |
| `src/db.ts` | Real | SQLite, notas, logs, scratchpads, backup |
| `src/orbiter_kernel.ts` | Stub | Bus de eventos, tipos base |
| `src/orbiter.ts` | Stub | Registro de herramientas, enriquecimiento |

## Cómo activar las mejoras opt-in

### Embeddings reales con Ollama

```bash
# en .env
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://localhost:11434/v1
LLM_EMBEDDING_MODEL=nomic-embed-text
```

### Handlers reales de escritorio

Ya están integrados en el dispatcher (`executeWebTool` → `executeRealDesktopTool`).
Solo hace falta activarlos en `.env` — todo path queda encerrado en el workspace:

```bash
AGLAIA_REAL_HANDLERS=1
# Opcional: dónde vive el workspace sandboxeado (default: ./aglaia-workspace)
# AGLAIA_WORKSPACE_DIR=/ruta/absoluta/al/workspace
```

Tools activables así: `desktop.fs.read`, `desktop.fs.write`, `desktop.terminal.execute`,
`readTextFile`, `writeTextFile`, `runLocalCommand`, `listDirectory`.
Sin el flag fallan cerradas con motivo explícito.

### Planificador con LLM

El planner se activa automáticamente cuando `LLM_PROVIDER` o `GEMINI_API_KEY` están configurados. Si no hay LLM disponible, usa `heuristicFallback`.

## Reconocimiento del Creador

Aglaia puede reconocer a su creador y darle prerrogativas exclusivas.

### Cómo se presenta el Creador

1. **Pantalla de desbloqueo / Sello del Creador (web)**: defina `AGLAIA_CREATOR_KEY` en `.env`. En el encabezado de la UI aparece el botón "Sello del Creador": ingrese esa clave y Aglaia lo reconocerá (cookie HttpOnly de 7 días). Alternativa: `POST /api/creator/present { "key": "..." }`.
2. **Fallback de operador único**: si no define `AGLAIA_CREATOR_KEY`, quien ingrese con `AGLAIA_API_KEY` es tratado como Creador (despliegue local monousuario).
3. **Telegram**: defina `AGLAIA_CREATOR_CHAT_ID` con el chat ID de su bot (envíe `/start` al bot y vea los logs, o use @userinfobot). Su chat recibe el sello automáticamente y puede usar el comando `/poder`. Con `AGLAIA_TELEGRAM_WHITELIST=1`, ningún otro chat recibe respuesta.

### Qué gana el Creador

| Prerrogativa | Descripción |
| --- | --- |
| **Voz de linaje** | `/api/chat` y Telegram inyectan un addendum de prompt: Aglaia lo dirige como `AGLAIA_CREATOR_NAME` (default "su Creador"), le habla con franqueza sobre sus mecanismos y acepta órdenes de configuración como prerrogativa natural. |
| **Auto-ejecución auditada** | `PermissionEngine.interceptCall(call, { role: "creator" })` colapsa las confirmaciones de riesgo ≤ `creatorAutoAllowMaxRisk` (default `medium`) en auto-ejecución, asentadas como `creator_privilege` en la auditoría. Los vetos absolutos (`blockedTools`, patrones prohibidos) siguen aplicándole: puede reformarlos, pero por la vía formal. |
| **Política viva** | `GET /api/creator/policy` + `PUT /api/creator/policy` (riskActions, vetos, trustedTools, techo de auto-ejecución). Reset con `POST /api/creator/policy/reset`. Elevar el techo a `critical` exige arrancar con `AGLAIA_CREATOR_UNRESTRICTED=1`. |
| **Auditoría soberana** | `GET /api/creator/audit` devuelve la traza completa de decisiones de permisos. |
| **Autoridad sobre sesiones** | `POST /api/creator/sessions/revoke` revoca todas las sesiones abiertas excepto la propia. |

El motor del Pacto (`getCovenantEngine()` en `src/creatorRoutes.ts`) es la instancia viva de `PermissionEngine` que gobierna `/api/creator/policy`; el kernel puede adjuntarla al `ReasonerEngine` para que la política reformada por el Creador gobierne también el loop cognitivo.

Variables (`ver .env.example`): `AGLAIA_CREATOR_KEY`, `AGLAIA_CREATOR_NAME`, `AGLAIA_CREATOR_CHAT_ID`, `AGLAIA_CREATOR_UNRESTRICTED`, `AGLAIA_TELEGRAM_WHITELIST`.

## CI

El proyecto usa GitHub Actions con 2 jobs:

- **lint-and-test**: `npm ci` → `tsc --noEmit` → `vitest run --reporter=verbose`
- **build**: `npm run build` con `GEMINI_API_KEY=""` para verificar que el bundle compila sin secretos

Los runs duplicados para el mismo ref se cancelan automáticamente.

## Hardening (auditoría 2026-12-20)

Informe completo en [`docs/AUDITORIA-2026-12-20.md`](./docs/AUDITORIA-2026-12-20.md). Resumen:

- **Bypass de clasificación cerrado**: declarar `sensitivity:"PUBLIC"` en los args ya NO baja la clasificación real del kernel (se toma siempre el nivel más fuerte).
- **Riesgo ALTO exige consentimiento**: `compactDatabase`, `runLocalCommand`, `desktop.terminal.execute` ya no se auto-aprueban sin canal humano. Opt-in para labs: `AGLAIA_AUTOAPPROVE_HIGH_RISK=1` o confirmación por Telegram.
- **Llamadas internas autenticadas**: el loop de chat y el bridge de Telegram ya no reciben 401 cuando `AGLAIA_API_KEY` está definida.
- **Telegram con allow-list**: `AGLAIA_TELEGRAM_ALLOWED_CHATS="id1,id2"` — sin ella el bot responde a cualquiera (warning en arranque).
- **SSRF guard en descargas de modelos**: hosts privados/loopback bloqueados; el `HF_TOKEN` solo viaja a `huggingface.co` real (antes `endsWith` aceptaba dominios falsos).
- **Secretos redactados también en logs** de ejecución de tools.
- **SQL Browser en conexión readOnly** a nivel de motor SQLite (defensa en profundidad).
- **Audit Ledger acotado** (2.000 bloques) para evitar leak en runs largos.
- **`sqlite3` eliminado** de dependencias (db usa `node:sqlite`); lockfile único (`package-lock.json`).

## Estructura

```
server.ts                 API + Gemini + OpenAI-compatible + registro de tools
src/
  App.tsx                 shell de la interfaz + navegación por pestañas
  LocalEnginePanel.tsx    panel de control del motor local
  PermissionEngine.ts     política de riesgos y confirmaciones
  PermissionEngine.test.ts tests del motor de permisos (10 casos)
  PermissionEngine.bordertests.test.ts tests borde (6 casos)
  embeddingProvider.ts    provider de embeddings semánticos
  embeddingProvider.test.ts tests de embeddings
  llmPlanner.ts           planificador con function-calling
  llmPlanner.test.ts      tests del planner (9 casos)
  engineManager.ts        llama-server embebido
  engineManager.test.ts   tests del engine (9 casos)
  modelLoader.ts          descarga por manifiesto + Range + SHA-256
  modelLoader.test.ts     tests del cargador (6 casos)
  orbiter.ts              núcleo de ejecución de herramientas
  orbiter_kernel.ts       bus de eventos y tipos
  orbiterKernelExtensions.ts augmentación idempotente de MemoryAgent/ReasonerEngine
  desktopHandlers.ts      handlers reales sandbox para escritorio
  db.ts                   SQLite (notas, logs, scratchpads, backup)
  logAnalytics.ts         analítica de ejecuciones
  components/             paneles (analytics, kernel, permisos, SQL, engine…)
metadata.json             manifiesto de app (export de AI Studio Build)
```

## Estado

Prototipo funcional con **tests automatizados** (150 casos: kernel guard, policy, redaction, mission compiler/runner, auth, PermissionEngine, planner, engineManager, modelLoader + SSRF, handlers sandbox).

Origen: export de **Google AI Studio Build**, reordenado y documentado por JACXAS.

Pendiente para producto: autenticación multiusuario, rate limiting, empaquetado de escritorio y landing pública.

```bash
npm test   # suite completa (150 tests)
npm run lint  # tsc --noEmit
npm run build # vite + esbuild
```

## Licencia

MIT © 2026 JACXAS — ver [LICENSE](./LICENSE).
