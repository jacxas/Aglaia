# Auditoría completa de Aglaia

**Objetivo:** determinar qué tan completo está el proyecto y qué falta para (a) ponerlo en producción y (b) reutilizar este "skin" de interfaz con otro modelo/otra IA.

**Fecha:** 2026-11-16 · **Rama auditada:** `arena/50209e1b-aglaia` @ `da78976`
**Método:** lectura del 100% del código + ejecución real (`npm install`, `tsc --noEmit`, `vitest`, `vite build`, arranque en dev y en producción, pruebas `curl` de los 24 endpoints).

> ⚠️ **ACTUALIZACIÓN:** este informe corresponde al estado `da78976`. El usuario mergeó cambios grandes en `main` (PR #17, commit `f8b7d81`). Ver la **§ Re-auditoría post PR #17** más abajo: el veredicto de viabilidad mejoró, pero el riesgo de seguridad escaló.

---

## 1. Veredicto en una línea

Es un **prototipo/demo de altísima calidad visual** con una arquitectura conceptualmente muy interesante (kernel + bus de eventos + motor de permisos), pero **no es un producto listo**: le falta seguridad, autenticación, tests de backend y —clave para tu caso— **desacoplar la marca/persona del código** para poder montar otra IA sobre este skin.

| Dimensión | Nota | Comentario |
|---|---|---|
| Diseño / UI / "wow factor" | **8,5 / 10** | 15 paneles, orbe animado en canvas, tipografía impecable, modo claro/oscuro |
| Arquitectura y legibilidad | **7 / 10** | Separación limpia (`db`, `orbiter`, `PermissionEngine`, `logAnalytics`), pero `server.ts` y `App.tsx` son monolíticos |
| Backend y robustez | **5 / 10** | 24 endpoints funcionando, pero sin streaming, sin límites, sin reintentos, sin apagado ordenado |
| Seguridad | **2,5 / 10** | Sin auth, sin rate limit, backup de BD y SQL arbitrario abiertos a cualquiera |
| Testing y calidad | **3 / 10** | 1 archivo de tests (10 casos) sobre 16.400 líneas; `strict` off; sin linter |
| DX / build / deploy | **6 / 10** | Build y `tsc` verdes, pero sin CI, sin Docker, sin healthcheck, dependencias muertas |
| Reutilización con otra IA | **5 / 10** | 105 menciones a "Aglaia", 578 clases doradas fijas, marca heredada de otro proyecto ("Claws") |
| **Global como producto** | **5,5 / 10** | |
| **Global como demo/portfolio** | **8 / 10** | |

---

## 2. Lo que verifiqué ejecutando (no leyendo)

| Prueba | Resultado |
|---|---|
| `npm install` | ❌ Falla en `sqlite3` (compila nativo). Con `--ignore-scripts` instala en 5 s → **esa dependencia no se usa** |
| `tsc --noEmit` | ✅ 0 errores |
| `tsc --noEmit --noUnusedLocals` | ⚠️ ~15 imports muertos (`Share2`, `XCircle`, `Play`, `Cpu`, `Shield`…) |
| `vitest run` | ✅ 10/10 tests pasan (solo `PermissionEngine`) |
| `vite build` | ✅ Build OK · ⚠️ 1 chunk de **1.043 kB (284 kB gzip)** |
| `npm run build` (vite + esbuild server) | ✅ `dist/server.cjs` 86 kB |
| Arranque dev (`tsx server.ts`) | ✅ Responde 200 · ⚠️ warning de SQLite experimental · `GET /` con Host ajeno (preview) → **403** |
| Arranque producción (`node dist/server.cjs`) | ✅ `/`, `/api/logs`, rutas SPA → 200, **acepta cualquier Host** |
| `GET /api/database/backup` sin credenciales | ❌ **200 + descarga de la BD completa** (40 kB) |
| `POST /api/chat` sin `GEMINI_API_KEY` | 500 con mensaje interno expuesto |

Modelos usados: `gemini-4-hydrogen` (verificado: existe, requiere `@google/genai` ≥ 2.32 — aquí 3.3.0 ✔) y `gemini-3.1-flash-tts-preview` (verificado: TTS real, en preview).

---

## 3. Mapa real del proyecto

```
server.ts        1.062 líneas · 24 endpoints + Gemini + loop de tool-calling
src/
  App.tsx        2.009 líneas · 30 useState · 7 useEffect · 15 paneles en una sola vista
  db.ts          1.304 líneas · node:sqlite (¡no sqlite3!) + espejo JSON
  PermissionEngine.ts 648      · motor de riesgo/confirmación (lo mejor del proyecto)
  orbiter_kernel.ts   673      · bus de eventos, registry de capacidades (handlers simulados)
  orbiter.ts          520      · enrutado local/remoto por política
  logAnalytics.ts     456      · analítica de ejecuciones
  components/    15 paneles (~9.900 líneas)
```

Conteo: **16.483 líneas de TS/TSX**, 1 archivo de tests, 51 `any`, 0 `ErrorBoundary`, 0 ESLint.

---

## 4. Bloqueadores (P0) — arreglar antes de que lo vea cualquier usuario

| # | Problema | Evidencia | Por qué es grave |
|---|---|---|---|
| 1 | **Sin autenticación en ningún endpoint** | `server.ts:193-1057` | Cualquiera con la URL lee conversaciones, notas y logs |
| 2 | **Backup de la BD público** | `server.ts:297` (verificado 200 sin sesión) | Exfiltración total del historial |
| 3 | **SQL arbitrario por regex** | `server.ts:410` + `db.ts:1028-1066` | El filtro busca palabras en el texto; un `SELECT load_extension(...)` o CTE elaborada puede colarse. Debe ser `db.open({ readOnly: true })` o una conexión `PRAGMA query_only=1` |
| 4 | **Coste de API sin límites** | `/api/chat` sin rate limit ni cap de `message`/`history` | Cualquiera puede quemar tu cuota de Gemini; el cliente manda `history` completo sin tope (`App.tsx:529`) |
| 5 | **El motor de permisos no protege el chat real** | `PermissionEngine` se instancia en el cliente (`SovereignKernelControl.tsx:29`); el loop de `server.ts:871-890` ejecuta tools sin pasar por él | El README afirma "audita cada acción": **hoy no es cierto** en el flujo principal. Es el punto que un revisor técnico va a marcar primero |
| 6 | **Handlers del kernel son stubs** | `orbiter_kernel.ts:159` (lee archivo → texto falso), `:226` ("Coverage: 100%"), `:268` (portapapeles devuelve `sk_live_...`) | Si lo presentás como "agente de escritorio real", es una demo engañosa y un riesgo reputacional |
| 7 | **Si distribuyes la plantilla descargable, distribuyes un modelo retirado** | `local_code_templates.ts:70` usa `gemini-2.5-flash` y SDK `^2.4.0` | Los bots Discord/Telegram/WhatsApp que genera el panel fallan en producción |

---

## 5. Faltantes de producto (P1)

- **Sin streaming**: `/api/chat` devuelve todo de golpe. Un asistente moderno debe usar SSE (`text/event-stream`). Ya hay un orbe animado esperando "pensar en vivo"; hoy solo simula.
- **Sin `/healthz`**, sin `SIGTERM`/`SIGINT` (cierra sucio en Cloud Run/Docker), sin `helmet`, `X-Powered-By` expuesto.
- **Sin límite de body**: `express.json()` sin `limit` (`server.ts:14`).
- **Sin ErrorBoundary**: un error en cualquiera de los 15 paneles deja la pantalla en blanco.
- **Sin persistencia de la política de permisos**: `updatePolicy()` vive en memoria; se resetea al recargar.
- **Persistencia frágil**: `syncJsonMirror` relee **todas** las tablas y reescribe el JSON entero en cada escritura (`db.ts:357`, 8 llamadas) → O(n) por log, y el `.json` puede crecer sin control. Los logs se truncan a 250 (`db.ts:738`), o sea que la "analítica histórica" tiene techo.
- **Sin migraciones versionadas** (hay un `ALTER TABLE` ad-hoc en `db.ts:459`).
- **Sin CI ni Docker**: no hay `.github/`, ni `Dockerfile`, ni `.eslintrc`/`prettier`.
- **Doble lockfile**: `bun.lock` + `package-lock.json` → versiones divergentes garantizadas.
- **`engines.node: ">=20"` es mentira**: `node:sqlite` necesita Node ≥ 22.5 (probado en v22.22.3, aún experimental).

---

## 6. Bugs de fidelidad visual (rápidos de arreglar, mucho impacto percibido)

1. **69 clases Tailwind que no existen y no generan CSS**: `slate-850` (20 usos), `yellow-650` (22), `yellow-750` (17), `yellow-450` (5), `zinc-850` (5). Verificado: `grep` en `dist/assets/*.css` → 0 resultados. Esos `hover:` y bordes simplemente no se pintan. Fix: declarar los tokens en `@theme` de `index.css` o reemplazar por la escala válida.
2. **Marca zombie "Claws" / "lobster"**: `index.html:6` (título de pestaña), `server.ts:1058` (log `🦞 Claws backend`), `server.ts:137` ("claws_data.db"), README. En la primera impresión, la pestaña dice "Claws: Local Lobster AI Assistant Hub".
3. **Puerto inconsistente**: README dice `localhost:3000`; el default real es **3001** (`server.ts:12`) y `.env.example` ni menciona `PORT`.
4. **`<html lang="en">`** con toda la UI en español (`index.html:2`).
5. **Métricas fingidas en la UI**: VRAM/NPU con `Math.random()` (`App.tsx:140,188`, `MicrokernelVisualizer.tsx:426`) y `getSystemInfo` devuelve `"6.36GB (53%)"` hardcodeado (`server.ts:140`).
6. **Micrófono**: `metadata.json` pide permiso de micrófono, pero no hay `getUserMedia` en el frontend; el nivel de audio es una simulación (`InteractiveConsole.tsx:39`).
7. **Respuestas sin formato**: los mensajes se renderizan como texto plano (`InteractiveConsole.tsx:298`) sin `whitespace-pre-wrap` ni markdown → los "bullets" y negritas que pide el prompt de diagnóstico se ven como un párrafo crudo.
8. **Sin code-splitting**: 1 MB de JS para cargar todos los paneles, aunque la mayoría estén colapsados.

---

## 7. Lo que está bien y hay que conservar

- **`PermissionEngine`** (648 líneas, 10 tests): clasificación por riesgo, escalado por señales (credenciales, comandos destructivos, rutas protegidas), `allow / confirm / block`, auditoría y espera asíncrona de confirmación. Es el componente más vendible del proyecto. Vale la pena convertirlo en paquete independiente (`@tuorg/permission-engine`).
- **`SovereignEventBus`** con tipado de eventos y `waitForEvent`: base sólida para todo lo demás.
- **`logAnalytics`**: normaliza timestamps y calcula series de latencia/outcomes. Buen cimiento para observabilidad real.
- **Cero `dangerouslySetInnerHTML` y cero `eval` en el render**; el único `Function()` está acotado por regex (`server.ts:160`).
- **`db.ts`** hace bien lo difícil: WAL/auto-vacuum incremental, backup consistente, health report, browser con identificadores escapados. Solo hay que cambiar de motor y de estrategia de espejo.
- **Estética**: el orbe en canvas, la paleta oro/grafito y las tipografías (Cormorant + Inter + JetBrains) son un diferencial real.

---

## 8. Plan de completado por fases

### Fase 0 — Higiene (medio día)
- [ ] Borrar de `package.json`: `sqlite3`, `@types/sqlite3`, `motion`, `autoprefixer`, `vite` duplicado en devDeps.
- [ ] `engines.node: ">=22.5"`; elegir **un** lockfile (npm o bun, no los dos).
- [ ] Reemplazar `slate-850`/`yellow-6xx`/`yellow-4xx`/`zinc-850` por tokens válidos.
- [ ] Corregir `index.html` (título, `lang="es"`), logs de arranque y README (puerto 3001, nombre real de la BD).
- [ ] `git rm` de los artefactos locales (`aglaia_data.*`, `dist/`) — ya están ignorados, no se versionan.

**Criterio de hecho:** `npm ci && npm run lint && npm test && npm run build` en verde en un clon limpio, en < 60 s.

### Fase 1 — Seguridad mínima (1–2 días) · **obligatoria antes de exponerlo**
- [ ] Capa de auth: API key de servicio o sesión firmada (cookie `httpOnly`) para todas las rutas `/api/**`, excepto `/healthz`.
- [ ] Rate limit por IP/ruta (`express-rate-limit`): 20 req/min en `/api/chat`, 60 en el resto.
- [ ] `express.json({ limit: '256kb' })`, `helmet()`, `app.disable('x-powered-by')`.
- [ ] Activar `PRAGMA query_only = 1` en la conexión de lectura del Table Browser y dejar de confiar en el regex.
- [ ] Proteger `/api/database/backup` + `/api/database/query` detrás del rol admin.
- [ ] Cap de `history` (últimos 20 turnos) y de longitud de `message` (4.000 chars) en el servidor.
- [ ] No devolver `err.message` crudo al cliente en producción.

**Criterio de hecho:** un `curl` sin credenciales a cualquier `/api/**` devuelve 401; un `curl` con 21 mensajes/min devuelve 429.

### Fase 2 — Que la promesa sea verdad (3–5 días)
- [ ] **Mover el `PermissionEngine` al servidor** y hacer que `/api/chat` pase cada `functionCall` por `interceptCall()`. Que el panel del cliente lo *observe* vía SSE, no que lo ejecute.
- [ ] Persistir política y auditoría (tabla `permission_audit` + `policy_state`) para que sobrevivan al refresh.
- [ ] Implementar de verdad, o marcar explícitamente como "simulado", los handlers de `orbiter_kernel.ts` (filesystem, terminal, clipboard).
- [ ] Actualizar `local_code_templates.ts` a `gemini-4-hydrogen` + `@google/genai ^3`. Si no lo vas a mantener, **quitá el generador de plantillas** de la UI.
- [ ] Añadir `/healthz`, cierre ordenado (`SIGTERM`), y `timeout` + reintento con backoff en las llamadas a Gemini.

**Criterio de hecho:** podés mostrar en vivo que un `writeScratchpad` con medio riesgo queda en pausa esperando confirmación, y que la decisión queda registrada tras reiniciar el server.

### Fase 3 — Calidad y despliegue (1 semana)
- [ ] **Streaming SSE** en `/api/chat` (el orbe ya está listo para reaccionar).
- [ ] Tests de backend con `supertest`: auth, 429, validaciones, tools, backup, SQL read-only. Meta realista: 40–60 casos.
- [ ] `strict: true` en `tsconfig` (por módulo, empezando por `db.ts` y `PermissionEngine.ts`), ESLint + Prettier, y CI (lint + test + build) en GitHub Actions.
- [ ] Code-splitting con `React.lazy` por panel; objetivo < 350 kB gzip en el bundle inicial.
- [ ] `Dockerfile` multi-stage + `docker-compose` con volumen para la BD.
- [ ] Quitar `sqlite3` y decidir el motor: `node:sqlite` (cero dependencias, experimental) o `better-sqlite3` (estable, requiere build). Hoy el código ya usa `node:sqlite`.
- [ ] Reemplazar el espejo JSON por backup bajo demanda o un `VACUUM INTO` periódico.
- [ ] Render de mensajes con `whitespace-pre-wrap` + markdown seguro (`react-markdown` sin `rehype-raw`).

**Criterio de hecho:** `docker run` levanta el servicio, `/healthz` responde, la primera respuesta del chat llega en streaming y la suite de tests cubre los caminos críticos.

### Fase 4 — Producto (1–2 semanas, opcional según tu objetivo)
- [ ] Autenticación multiusuario real (OAuth o email+pass) con aislamiento de datos por usuario (`user_id` en las 4 tablas).
- [ ] Landing pública separada del panel (hoy todo está detrás de la misma vista).
- [ ] Empaquetado de escritorio (Tauri/Electron) si el argumento es "privacidad local".
- [ ] Sustituir métricas simuladas de VRAM/NPU por datos reales o eliminarlas.

---

## 9. Cómo reutilizar este skin con **otra IA** (tu caso concreto)

Hoy la identidad está *incrustada*, no configurada:

| Acoplamiento | Magnitud medida | Qué hacer |
|---|---|---|
| Nombre/persona "Aglaia" | **105 menciones en 18 archivos** | `src/brand.ts` con `{ name, tagline, welcome, signature }` + `persona.ts` con el system prompt (hoy vive en `server.ts:34`, pero también en `local_code_templates.ts:44`) |
| Paleta dorada | **578 clases** `yellow-*/amber-*` en 15 componentes | Tokens semánticos en `@theme` (`--color-accent`, `--color-accent-soft`, `--color-surface`) y reemplazo mecánico |
| Textos "cortesanos" | 26 cadenas ("Codicilo", "Santuario", "oráculo") | Diccionario i18n mínimo (`t('scratchpad')`) |
| Proveedor LLM | `GoogleGenAI` acoplado en `server.ts` (4 llamadas) | Interfaz `LlmProvider { chat(); speak(); }` con implementaciones `gemini`, `openai`, `anthropic`, `ollama` |
| Tools | Declaraciones Gemini + `if/else` gigante (`server.ts:871`) | Registro único: `[{ schema, handler, risk }]` → se convierte en `FunctionDeclaration` **o** en JSON Schema de OpenAI sin tocar la lógica |
| TTS | `gemini-3.1-flash-tts-preview` hardcodeado | Mismo `LlmProvider.speak()` |

**Orden recomendado:** (1) `brand.ts` + tokens de color → (2) `LlmProvider` + registro de tools → (3) recién entonces renombrar la UI. Si invertís el orden, vas a reescribir los componentes dos veces.

Un `LlmProvider` mínimo alcanza para arrancar:

```ts
// src/llm/provider.ts
export interface ToolCall { id: string; name: string; args: Record<string, any>; }
export interface LlmTurn {
  text: string;
  toolCalls: ToolCall[];
  sources?: { title: string; uri: string }[];
  searchQueries?: string[];
}
export interface LlmProvider {
  chat(input: {
    system: string;
    messages: Array<{ role: 'user' | 'assistant'; text: string }>;
    tools: Array<{ name: string; description: string; parameters: unknown }>;
    allowWebSearch?: boolean;
  }): Promise<LlmTurn>;
  speak(text: string, voice?: string): Promise<{ base64Audio: string }>;
}
```

Con esa interfaz, `server.ts` deja de importar `@google/genai` y podés enchufar cualquier otra IA sin tocar UI, permisos ni analytics.

---

## 10. Checklist final: ¿está "completo"?

| Requisito | Estado |
|---|---|
| Compila, construye y arranca | ✅ |
| UI completa y coherente | ✅ (con los 69 estilos roto) |
| Chat con LLM real + búsqueda web | ✅ |
| Persistencia (mensajes, notas, logs) | ✅ |
| Observabilidad y analítica | ✅ (datos recortados a 250 logs) |
| Motor de permisos probado | ✅ (aislado, 10 tests) |
| Motor de permisos aplicado al flujo real | ❌ |
| Autenticación / multiusuario | ❌ |
| Rate limiting / control de coste | ❌ |
| Streaming | ❌ |
| Tests de backend | ❌ |
| CI / Docker / healthcheck | ❌ |
| Marca desacoplada (white-label) | ❌ |
| Afirmaciones del README respaldadas por el código | ⚠️ parcialmente |

**Resumen:** para *mostrarlo* está muy bien; para *entregarlo* faltan Fase 0 y Fase 1 (2–3 días de trabajo) y, si querés montar otra IA encima, la Fase 4 de abstracción (3–4 días). El resto es madurez que podés ir sumando.

---

## Anexo: cómo reproducir esta auditoría

```bash
npm install --ignore-scripts          # sqlite3 rompe la instalación normal
npx tsc --noEmit                      # 0 errores
npx tsc --noEmit --noUnusedLocals     # ~15 imports muertos
npx vitest run                        # 10/10
npm run build                         # bundle 1.043 kB / 284 kB gzip
PORT=3311 npx tsx server.ts           # dev: 200 en localhost, 403 con Host de preview
NODE_ENV=production PORT=3312 node dist/server.cjs
curl -s -D - -o /tmp/b.db localhost:3312/api/database/backup   # 200 sin credenciales
grep -c "bg-slate-850" dist/assets/*.css                       # 0 → clase inexistente
```

---

# Re-auditoría post PR #17 (commit `f8b7d81`, rama `arena/9ef54edb-aglaia`)

**Veredicto: SÍ sigue siendo viable, y la viabilidad mejoró claramente** (de ~5,5 a ~7/10 como producto). La dirección es exactamente la que este informe recomendaba: abstracción de proveedor LLM + motor local + CI + tests + handlers reales. **Pero el bloqueador #1 de seguridad no solo persiste: escaló de gravedad**, porque ahora hay endpoints que escriben archivos del repo.

Verificado ejecutando (worktree sobre `origin/main`, sin tocar la rama de trabajo):
`npm install --ignore-scripts` OK · `tsc --noEmit` 0 errores · **67/67 tests en 7 archivos** (antes 10) · build OK (JS 1.056 kB) · server bootea · smoke 200 en `/api/llm/status`, `/api/engine/status`, `/api/autoheal/*`, `/api/codeheal/*`, `/api/business-heal/*`, `/api/telegram/status` · **en vivo:** `POST /api/codeheal/enable` sin credenciales → `{"ok":true,"enabled":true}` · `GET /api/database/backup` sigue devolviendo la BD completa sin auth (200, 40 KB) · terminal real no alcanzable por `/api/tools/execute` ("Unsupported tool") → correcto, es opt-in.

## Lo que resolviste del informe

| Ítem del informe original | Estado |
|---|---|
| Abstracción de proveedor LLM | ✅ `src/llmProvider.ts`: `gemini \| openai-compatible` (Ollama por defecto en `localhost:11434`), con tool-calling; `/api/chat` bifurca por proveedor; `/api/llm/status`. Es la interfaz que pedía el informe |
| Motor local 100% autónomo | ✅ `modelLoader.ts` + `engineManager.ts` (llama-server, GGUF Llama-3.2-1B vía HF) + `models/manifest.json` + `LocalEnginePanel.tsx` + `/api/engine/*` |
| Handlers de escritorio "teatro" | ✅ `src/desktopHandlers.ts`: fs.read/fs.write/terminal **reales**, con blocklist destructiva (rm -rf, mkfs, dd, fork bomb, curl\|sh), blocklist de env con secretos, workspace-path resolution, timeout 60 s, límites de salida. Opt-in vía `AGLAIA_REAL_HANDLERS=1` |
| Tests casi inexistentes | ✅ 67 tests: PermissionEngine bordertests, healers, modelLoader, engineManager, llmPlanner |
| Sin CI / Docker | ✅ `.github/workflows/ci.yml` (tsc + vitest + build) y `Dockerfile` + `docker-compose.yml` |
| Confirmación humana | ✅ puente Telegram con confirmación interactiva para `SENSITIVE_TOOLS` e historial acotado (`slice(-20)`) |
| Self-healing | ✅ `autoHeal`, `codeHeal`, `business-heal` con backup + rollback + verificación `tsc` antes de confirmar el parche |
| Docs | ✅ README reescrito, `.env.example` completo |

## Lo que sigue igual + hallazgos NUEVOS

### P0 — ahora más graves que antes
1. **Auth sigue en 0 endpoints (ahora ~60), y el riesgo escaló a escritura de código.** `codeheal`/`business-heal` escriben archivos del repo (`fs.writeFileSync(cwd + patch.file)`) con backup/rollback, pero sin identidad detrás. Probado en vivo: `POST /api/codeheal/enable` se auto-activa sin credenciales. Hoy: cualquiera con acceso al puerto puede activar el healer y aplicar parches → equivalente a ejecución remota de código. **No exponer el servicio hasta poner auth.**
2. **CI nuevo va a fallar en GitHub Actions: corre en `node-version: "20"`, pero `businessLogicHealer.ts` importa `db.ts` (`node:sqlite`, requiere Node ≥ 22.5) y esa cadena llega a los tests** (el warning experimental de SQLite apareció en el run local de vitest). Fix de 1 línea: `node-version: "22"` (y corregir `engines` a `">=22.5"`).
3. Rate limit, `helmet`, límite de body: siguen ausentes, ahora con 60 endpoints.

### P1 — igual que antes
- `PermissionEngine` sigue sin aparecer en `server.ts`: la confirmación real es Telegram, el engine sigue decorativo en el flujo de `/api/chat`.
- `sqlite3`/`motion` siguen en deps, `vite` duplicado, doble lockfile (`bun.lock` + `package-lock.json`), `engines: ">=20"` incorrecto.
- Marca: `<title>Claws: Local Lobster AI Assistant Hub</title>` sigue en `index.html:6`; 20 usos de `slate-850`; `strict` off; bundle 1.056 kB sin code-splitting.

### Prioridad recomendada ahora
1. **Auth única** delante de `/api/**` (1 middleware). Sin esto, no exponer: con los healers activables es RCE. → ✅ **HECHO** (commit `d602c65`: `AGLAIA_API_KEY` + cookie de sesión + Bearer + rate-limit de login + `/healthz`; 17 tests; flujo verificado con curl)
2. **CI a Node 22** (1 línea) + `engines` correcto. → ✅ **HECHO** (commit `d602c65`)
3. Healers de código **deshabilitados por defecto** (env `AGLAIA_ENABLE_HEALERS=1` + auth), en vez de toggle público. → ✅ **HECHO**: gate en server.ts bloquea POST de `/api/autoheal/*`, `/api/codeheal/*`, `/api/business-heal/*` sin el env (GET de estado sigue visible). Verificado en vivo: enable→403 con mensaje, status→200.
4. Recién después: brand.ts/tokens de color para white-label, y marcar el resto del roadmap original. → ✅ **HECHO**: `src/brand.ts` con los tokens reales (`#d4af37`, `#050505`, Cinzel, materiales del orbe con semántica de sensibilidad) + tokens en `@theme` de `index.css` (genera `bg-gold`, `text-obsidian`, `font-title`...) + clases firma `.glass` y `.pulse-gold`. `AuthGate` y el encabezado de `App.tsx` consumen `BRAND`.

### PORT DEL KERNEL COMPLETADO (commit `94adb91`)

El hallazgo **"PermissionEngine decorativo, no protege el chat real" (P0 #5 del informe)** quedó **resuelto**: se portó el kernel AGLAIA OS Tauri (jun-2026, recuperado del disco dañado) al backend web.

**Módulos portados a `src/kernel/`** (fuente: `docs/legado-aglaia/aglaia-os/kernel/`):
`event-bus` · `policy-engine` (clasificación PUBLIC→CRITICAL + hard gate) · `redaction-engine` (5 etapas) · `orb-router` (visual states) · `tool-registry.v2` · `trust-engine` (confianza en 5 dimensiones: tool/workspace/policy/history/session) · `permission-engine` (GRANTED/REQUIRES_CONSENT/REQUIRES_SPECIAL_CLEARANCE/FORBIDDEN) · `audit-ledger` (hash-chain con SHA-256 real de node:crypto).

**Nueva jerarquía en la web** (`src/kernel/guard.ts` = Runtime mínimo):
```
toolCall → PolicyEngine.classify(args) → PolicyEngine.evaluate(sens vs capacidad, red)
         → PermissionEngine.evaluateV2 (Trust 5D) → [Redaction in-place de args] → handler
```
- `/api/chat` (Gemini): cada `functionCall` pasa por el guard; secretos redactados del historial y del mensaje **antes** de llegar al LLM (SecretDetector siempre; pipeline completo con búsqueda web).
- `/api/tools/execute`: mismo guard (403 con motivo) — cubre también el loop openai-compatible, que ejecuta vía HTTP self-call.
- `/api/kernel/status`: inventario de 14 tools, estado del orbe, audit chain verificada, bus de eventos.
- Confirmación humana: si hay `chatId` de Telegram, canal interactivo; sin canal, REQUIRES_* se auto-aprueba **con bloque en el Audit Ledger** (`KERNEL_CONSENT_AUTOPROVED`).
- Cada decisión y cada outcome alimentan el Trust Engine (aprendizaje de reputación por tool).

**Verificación operacional (en vivo, modo local):** tool inocua → 200; args con `sk_live_` → **403 POLICY_BLOCKED** ("Datos clasificados como CRITICAL — Denegado por el Covenant"); keyword prohibida (`move_money`) → **FORBIDDEN**; audit chain en 5+ bloques con `verifyChain: valid`; logs del guard visibles en el panel de agent logs. **25 tests nuevos** (109/109), `tsc` y build en verde.

**Bug del kernel original encontrado por los tests:** el array de etiquetas del clasificador tenía 4 entradas para 6 patrones (un `sk_live_` reportaba "AWS Secret Key"). Corregido en el port.

**Segunda ola del port (commit `88c683f`):** `mission-compiler` + `capability-graph` también portados. `registerWebTools` registra nodos del grafo; `POST /api/kernel/mission/compile` (dry-run) y `GET /api/kernel/mission/graph` expuestos. En vivo: goal "writeScratchpad" → manifiesto válido (trust 87, rollback disponible), "runLocalCommand" → destructiva con `trustRequired: confirm`, goal inválido → error explícito. El linaje del kernel Tauri está ahora completo en la web salvo `planner` (reemplazado por el LLM real) y `tauri-bridge` (reemplazado por handlers Node).

**Tercera ola — Mission Runner (commit `24ae965`):** las misiones ya se **ejecutan**. `executeMission()` compila → por paso: kernel guard → dispatcher real → outcome al Trust Engine → bloques `MISSION_*` en el ledger. Dispatcher único `executeWebTool()` compartido por `/api/tools/execute`, el chat y las misiones. `POST /api/kernel/mission/execute` responde 200/403/422 según completed/halted/failed. En vivo: misión real `completed` (48 ms), misión con `sk_live_` → `halted` "detenida por el Covenant", goal inválido → 422; audit chain válida con 16 bloques. La jerarquía AGLAIA OS (Planner→Policy→Permission→Runtime→Tools) está íntegra en la web.

### Para el objetivo "reutilizar con otra IA"
El backend **ya está listo**: `LLM_PROVIDER=openai-compatible LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=...` (o Gemini por defecto) cambia de cerebro sin tocar la UI. El motor local (GGUF + llama-server) incluso elimina la dependencia de APIs externas. Falta la parte de marca (`brand.ts`, tokens de color) solo si el objetivo es white-label visual.

---

# Material de referencia recuperado (post-auditoría)

Se rescató del disco dañado el proyecto **AGLAIA OS Tauri original** (junio 2026), ancestro de este skin, y quedó documentado en `docs/legado-aglaia/` (ver `CATALOGO.md` y `aglaia-os/README-LEGADO.md`). Impacto en este informe:

1. **Tokens reales de la identidad "etiqueta negra"** (de `root/index.css`, ya no inferidos): oro `#d4af37`, oro brillante `#f9e2af`, obsidiana `#050505`, grafito `#1a1a1a`, marfil `#fffff0`; fuentes **Cinzel** + Cormorant Garamond + Inter; glassmorphism `.glass`; orbe con materiales `gold_liquid/graphite/bronze_sealed/opal_iridescent/red_error/divided`. La sección 9 puede implementarse con estos valores exactos.
2. **La Fase 2 tiene un atajo**: el kernel Tauri trae implementados y conectados el Runtime único, Execution Engine, Permission Engine (con Trust + Policy engines), Redaction Engine (sanitiza secretos — justo lo que el skin web no hace con `history`) y Mission Compiler. Son TypeScript puro salvo `tauri-bridge`; portarlos al backend Express implementa la Fase 2 con código ya existente en lugar de construirlo desde cero.
3. **Procedencia confirmada**: el propio mensaje de commit del rescate (2026-12-18) dice "Nada de esto existe en github.com/jacxas/Aglaia" — este material no está duplicado en el repo y debe conservarse.
