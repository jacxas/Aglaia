# Auditoría técnica Aglaia — 2026-12-21

Alcance: `main` tras el merge de PR #20 (`4094f69`), incluyendo la verificación
de integridad del Sello del Creador (PR #21) tras el merge que resolvió
Copilot. Metodología: escaneo automatizado (`npm audit`, grep de anti-patrones),
dos pasadas exhaustivas de lectura de `server.ts` + `src/**`, y parcheo
verificado con la suite completa.

## Verificación de integridad post-merge (Copilot)

El conflicto del merge `audit-fixes/2026-12-20` (resuelto por Copilot) **no
degradó el sistema del Creador**: `src/creator.ts`, `src/creatorRoutes.ts`,
`src/components/CreatorSeal.tsx` y todo el cableado en `server.ts`
(`attachRoleResolution`, `registerCreatorRoutes`), `App.tsx` (Sello en el
header), `PermissionEngine.ts` (parámetro `role`) y `telegramBridge.ts`
(`/poder`) están intactos. Verificado con: tsc 0 errores, 179/179 tests, build
de producción y CI de GitHub (`build` + `lint-and-test` en success).

## Hallazgos de seguridad

| # | Severidad | Hallazgo | Estado |
|---|-----------|----------|--------|
| S1 | ALTA | Healers: la confirmación de Telegram **se saltaba si no había `TELEGRAM_BOT_TOKEN`** — un `chatId` arbitrario en el body bastaba para aplicar código propuesto por el LLM al repo | ✅ Corregido (fail-closed + `AGLAIA_HEALERS_AUTOAPPROVE`) |
| S2 | ALTA | Modo abierto sin `AGLAIA_API_KEY` + bind `0.0.0.0` por defecto: `/api/**` (SQL, backup de BD, tools, misiones) expuesto a toda la red | ✅ Corregido (bind según modo; Docker conserva `AGLAIA_HOST=0.0.0.0`) |
| S3 | MEDIA | SSRF residual: los 4 fetch del model loader usaban `redirect:"follow"` — un redirect del servidor origen podía apuntar a `169.254.169.254`/loopback sin revalidación; además DNS rebinding | ✅ Corregido (`fetchGuarded` revalida cada hop, cap de 5 redirects, `Authorization` no cruza a hosts no-HF) |
| S4 | MEDIA | `/api/creator/present` sin rate limit: fuerza bruta de `AGLAIA_CREATOR_KEY` | ✅ Corregido (10/min por IP, igual que login) |
| S5 | MEDIA | Cookies `aglaia_session`/`aglaia_creator` sin atributo `Secure` | ✅ Corregido (`secure: req.secure`, activo con `AGLAIA_TRUST_PROXY=1` detrás de TLS) |
| S6 | MEDIA | `/api/engine/start` aceptaba `modelPath`/`loraPath` arbitrarios del disco | ✅ Corregido (allow-list `MODELS_DIR`; override `AGLAIA_ALLOW_ANY_MODEL_PATH=1`) |
| S7 | MEDIA | Sin rate limit en endpoints costosos (`/api/chat` = hasta 5 iteraciones Gemini + Search): DoS de cuota/coste | ✅ Corregido (chat/speak 30/min, tools 60/min, webhook 30/min, missions 20/min) |
| S8 | MEDIA | `POST /api/logs` sin límites: envenenamiento de logs que alimentan los scans LLM de los healers | ✅ Corregido (caps type 120, message/meta 8000) |
| S9 | BAJA | API key de Gemini en query string (`?key=…`) en planner y embeddings: fuga en logs de proxies/APM | ✅ Corregido (header `x-goog-api-key`) |
| S10 | BAJA | Enlaces `<a href>` con URIs de grounding del LLM sin validar esquema (`javascript:`) | ✅ Corregido (solo http/https se enlazan) |
| S11 | BAJA | `X-Powered-By: Express` expuesto; `req.ip` detrás de proxy sin `trust proxy` | ✅ Corregido (`app.disable("x-powered-by")`, `AGLAIA_TRUST_PROXY=1` opt-in) |
| S12 | CRÍTICO (npm audit) | `tar@7.5.17` con 24 advisories GHSA — era una **entrada huérfana del lockfile** (resto de la eliminación de `sqlite3`/`node-gyp`), no una dependencia real del runtime | ✅ Corregido (lockfile regenerado: `npm audit` → **0 vulnerabilidades**) |

### Riesgos aceptados / documentados (sin cambio en este PR)

- **Terminal real opt-in** (`AGLAIA_REAL_HANDLERS=1`): `desktop.terminal.execute`
  ejecuta comandos vía shell con deny-list de patrones destructivos. Es RCE por
  diseño, activable explícitamente y con guard de riesgo ALTO (confirmación o
  `AGLAIA_AUTOAPPROVE_HIGH_RISK`). Recomendación a futuro: allow-list de
  comandos por objetivo o desactivarlo en despliegues expuestos.
- `calculateExpression` usa `Function()` con allow-list estricta de caracteres
  (solo dígitos y operadores) y límite de longitud. Riesgo residual mínimo.
- `PRAGMA` sin `=` en `/api/database/query` pasa el filtro regex, pero la
  conexión readOnly del motor lo neutraliza; conviene endurecer el filtro.

## Deuda técnica y componentes simulados (mapa)

Priorizada por impacto; es el roadmap recomendado para los próximos ciclos.

1. **Doble kernel (L)** — `SovereignKernelControl` + `orbiter_kernel.ts`
   instancian en el navegador un kernel paralelo con stubs (stdout falso,
   clipboard falso, auto-heal teatral) mientras el kernel real del servidor
   (`/api/kernel/*`, mission runner, audit ledger) no tiene UI. ~4.5k líneas
   redundantes y una ilusión de capacidades. Decidir cuál es canónico.
2. **Healers a medio construir (M)** — diagnóstico LLM solo vía
   `openai-compatible` (con Gemini configurado no operan); estado de parches en
   memoria volátil (`PATCHES_DIR` nunca escrito); 26 endpoints sin UI; imports
   muertos en `autoHeal.ts`. Necesario para el plan de auto-reparación real.
3. **Persistencia (M)** — `syncJsonMirror` relee y reescribe todo el JSON en
   **cada** escritura; writes multi-paso sin transacción (`addAgentLog`);
   `MAX(id)+1` manual en vez de AUTOINCREMENT; `getMessages()` sin límite.
4. **Monolitos (M/L)** — `App.tsx` (2.032 líneas) y `server.ts` (1.905 líneas).
   Extraer routers de Express y contexts de React.
5. **Datos falsos que contaminan el LLM (S/M)** — telemetría VRAM/NPU
   hardcodeada (`App.tsx:120-134`) que se inyecta además en prompts de
   diagnóstico; logs sembrados con agentes inexistentes (`/api/logs/seed`);
   duraciones aleatorias persistidas; baselines de salud SQLite sintéticas.
   Marcar `source: 'sample_seed'` y excluir del analytics.

Inventario de mocks: `OrbiterPlayground` (workflow con `setTimeout`),
`MicrokernelVisualizer` (DAG simulado), `TerminalSetup` (terminal client-side),
`PermissionCovenantEngine` (reglas locales no sincronizadas con
`PUT /api/creator/policy`), `ToolRegistryManifesto` (registro no persistido),
integraciones decorativas (los tokens que se escriben en la UI nunca llegan al
servidor; el único bridge real es Telegram). El plan heurístico por keywords de
`orbiter_kernel.ts` sigue siendo el único usado en la UI pese a existir
`llmPlanner` con LLM.

## Endpoints huérfanos (backend sin consumidor)

`GET /api/analytics`, `/api/orbiter/tools`, `/api/orbiter/enrich`,
`/api/kernel/status`, `/api/kernel/mission/graph|compile|execute`,
`/api/llm/status`, `/api/telegram/status`, `/api/models/manifest`, los 26 de
healers y del dominio Creador: `powers`, `policy` GET/PUT, `policy/reset`,
`audit`, `sessions/revoke`. No hay frontend llamando a rutas inexistentes; la
desconexión es unidireccional (backend sobredimensionado).

## Cambios de este hardening (archivos)

- `src/modelLoader.ts` — `fetchGuarded` (revalidación por hop), `assertModelPathInModelsDir`.
- `src/codeHealer.ts` / `src/businessLogicHealer.ts` — fail-closed en
  confirmación; backup del ORIGINAL (bug corregido); rollback ya no escribe
  `proposedCode` antes de restaurar (bug corregido).
- `src/auth.ts` / `src/creatorRoutes.ts` — cookies `Secure`, rate limit del Sello.
- `server.ts` — `x-powered-by` off, `AGLAIA_TRUST_PROXY`, rate limiters,
  caps de `/api/logs`, guard de paths del engine, bind por modo.
- `src/llmPlanner.ts` / `src/embeddingProvider.ts` — API key por header.
- `src/components/InteractiveConsole.tsx` — hrefs http(s) only.
- `Dockerfile` (`AGLAIA_HOST=0.0.0.0`), `.env.example` (4 variables nuevas),
  `package-lock.json` regenerado, `src/auditHardening.test.ts` (11 tests nuevos).

## Verificación

- `npx tsc --noEmit`: 0 errores.
- `vitest run`: **190/190** (20 archivos; 11 tests nuevos de hardening).
- `npm run build`: OK.
- `npm audit`: **0 vulnerabilidades** (antes: 1 crítica).
