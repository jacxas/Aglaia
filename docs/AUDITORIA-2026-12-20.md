# Auditoría Aglaia — 2026-12-20

**Alcance:** `main` @ `34ae0e2e` (merge PR #19, dependabot) + verificación en vivo de los fixes de esta auditoría (rama `audit-fixes/2026-12-20`).
**Método:** lectura completa de `server.ts` (1.880 líneas), `src/auth.ts`, `src/db.ts` (1.310), kernel portado (`src/kernel/*`, 11 módulos), `src/modelLoader.ts`, `src/telegramBridge.ts`, `src/engineManager.ts`, `src/desktopHandlers.ts`, `src/llmProvider.ts`, infra (Dockerfile, docker-compose, CI, .env.example), grep de secretos y de simulaciones en los 17 componentes UI. Suite ejecutada localmente y servidor levantado en vivo para reproducir vulnerabilidades.

## 0. Estado de la base sobre la que se audita

La ola de cambios posterior a la revisión original (PRs #17, #18, #19 + merges del 2026-12-19) resolvió la mayoría de los hallazgos de la primera revisión:

| Crítica original (2026-12-17) | Estado en main @ 34ae0e2e |
| --- | --- |
| Sin CI | ✅ Resuelto — `.github/workflows/ci.yml` (tsc + vitest + build, Node 22) |
| Sin auth | ✅ Resuelto — `src/auth.ts`: cookie HttpOnly + Bearer, timing-safe, rate-limit login 10/min |
| Handlers stub sin sandbox | ⚠️ Parcial — handlers sandboxeados existen (`desktopHandlers.ts`) pero el dispatcher no los conectaba (ver F-07) |
| Secrets sin redactar hacia el LLM | ✅ Resuelto — Redaction Engine portado; `/api/chat` redacta history + mensaje |
| Sin kernel de permisos real | ✅ Resuelto — port AGLAIA OS: Policy → Trust/Permission → Redaction + Audit Ledger hash-chain |
| Migración sqlite3 → node:sqlite | ✅ Código resuelto (`db.ts` usa `DatabaseSync`); ⚠️ `sqlite3` seguía en package.json (ver F-12) |
| `server.ts`/`App.tsx` monolíticos | ❌ Pendiente — server.ts creció a 66 KB / ~1.880 líneas |
| Lockfiles duplicados | ❌ Pendiente en main — resuelto en esta auditoría (F-13) |
| Autoheal = RCE abierto | ✅ Resuelto — gated tras `AGLAIA_ENABLE_HEALERS=1`, solo GET sin flag |

Verificación base: `tsc --noEmit` limpio, **121/121 tests verdes**, build OK, sin secretos reales en el repo (todo `sk_live_`/`AIza…` es fixture de test o patrón de redacción).

## 1. Hallazgos (ordenados por severidad)

### F-01 · CRÍTICO — Bypass de clasificación vía `params.sensitivity` (fix ✅)
**Dónde:** `src/kernel/guard.ts`, línea de clasificación del gate.
**Reproducido en vivo:** `POST /api/tools/execute` con `{"toolName":"writeScratchpad","args":{"content":"sk_live_51ABCDEF1234567890","sensitivity":"PUBLIC"}}` devolvía **200 OK** — el sk_live_ pasaba sin redacción y sin bloqueo CRITICAL. El guard tomaba `(params?.sensitivity) || classification.level`, o sea que el **caller definía su propia clasificación**.
**Fix:** `strongestSensitivity(declared, classification.level)` — el caller puede elevar pero jamás bajar el nivel. Test: `guard.downgrade.test.ts`.

### F-02 · CRÍTICO — Riesgo ALTO auto-aprobado sin canal humano (fix ✅)
**Dónde:** `src/kernel/guard.ts` (rama `REQUIRES_*` sin `opts.confirm`).
Cualquier herramienta de riesgo alto (`compactDatabase`, `runLocalCommand`, `desktop.terminal.execute`) se auto-aprobaba sin confirmación cuando no había Telegram — en modo local abierto (sin `AGLAIA_API_KEY`) eso era RCE de un clic para cualquiera de la LAN.
**Reproducido en vivo:** `compactDatabase` auto-aprobada con registro `KERNEL_CONSENT_AUTOPROVED`.
**Fix:** riesgo ALTO sin canal de confirmación → **denegado** con motivo explícito, salvo `AGLAIA_AUTOAPPROVE_HIGH_RISK=1` o `confirm` real (Telegram chatId). Riesgo medio/bajo conserva el comportamiento documentado. Mission Runner: pasos high-risk ahora `halted` con motivo (coherente con su semántica de veto). Tests incluidos.

### F-03 · ALTO — Llamadas internas al propio server sin auth (fix ✅)
**Dónde:** `server.ts` loop openai-compatible (`fetch → /api/tools/execute`) y `telegramBridge.onMessage` (`fetch → /api/chat`).
**Reproducido en vivo:** con `AGLAIA_API_KEY` definida, cualquier `POST /api/tools/execute` sin header devuelve **401** → el tool-calling del chat local y el bridge de Telegram quedaban rotos en modo autenticado.
**Fix:** `internalLoopbackHeaders()` añade `Authorization: Bearer ${AGLAIA_API_KEY}` a los fetch loopback.

### F-04 · ALTO — Bridge de Telegram sin allow-list (fix ✅)
**Dónde:** `src/telegramBridge.ts`. Cualquier persona que descubra el bot consumía tu cuota de Gemini y podía disparar tools.
**Fix:** `AGLAIA_TELEGRAM_ALLOWED_CHATS="id1,id2"`; chats desconocidos rechazados con warn; callbacks (approve/deny) solo válidos desde el chat que originó la petición; estado visible en `/api/telegram/status` (`allowedChatsConfigured`). Sin configurar sigue aceptando (retro-compatible) con warning en arranque.

### F-05 · ALTO — SSRF en `/api/models/manifest` y `/api/models/download` (fix ✅)
**Dónde:** `src/modelLoader.ts`. La hardening previa evitaba la fuga de `HF_TOKEN` pero permitía fetch a hosts internos (`169.254.169.254`, `127.0.0.1:*`, 10/8…). Además el check de token usaba `hostname.endsWith("huggingface.co")`, que acepta dominios falsos como `evilhuggingface.co`.
**Reproducido en vivo:** antes del fix, la URL `http://169.254.169.254/latest/meta-data/` llegaba a hacer fetch.
**Fix:** `assertPublicHttpUrl()` — esquema http/https, sin userinfo, DNS resuelto y bloqueo de rangos privados/loopback/link-local (IPv4+IPv6, incl. CGNAT y `::ffff:` mapped); `isHuggingFaceHost()` exacto o subdominio; `filename` con `path.basename` + rechazo de nombres ocultos. Override para labs locales: `AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS=1`. Tests: `modelLoader.ssrftest.test.ts`.

### F-06 · MEDIO — Secretos sin redactar en `agent_logs` (fix ✅)
**Dónde:** `server.ts`, log `Ejecutando rito '${name}' con parámetros: ${JSON.stringify(args)}` — args sin redactar iban al log persistente cuando la redacción no era obligatoria (tools locales).
**Fix:** `redactSecretsText()` aplicado antes de persistir. (`steps[].args` que vuelve al cliente no se toca: el cliente los envió.)

### F-07 · MEDIO — Tools anunciadas pero no ejecutables / handlers muertos (fix ✅)
**Dónde:** `server.ts` registraba `listDirectory`, `readTextFile`, `writeTextFile`, `runLocalCommand`, `desktop.*` en el Tool Registry + Capability Graph + Mission Compiler, pero `executeWebTool()` solo tenía 8 casos → `Unsupported tool`. Además el bloque de arranque parcheaba una instancia `DesktopAgent` **huérfana** que jamás se usaba (mi PR #11 se había integrado a medias).
**Fix:** `executeRealDesktopTool()` enruta `desktop.fs.read/write`, `terminal.execute`, `readTextFile`, `writeTextFile`, `runLocalCommand`, `listDirectory` a los handlers sandboxeados reales (workspace `AGLAIA_WORKSPACE_DIR`, default `<cwd>/aglaia-workspace`), con opt-in `AGLAIA_REAL_HANDLERS=1` y fail-closed con motivo si no está activo. Nuevo handler `realFsListHandler`. **Reproducido en vivo:** `desktop.fs.read` y `listDirectory` ejecutan y devuelven contenido real.
**Extra hardening en handlers:** check de symlink-escape también en **escritura** (antes solo en lectura) y lstat antes de read.

### F-08 · MEDIO — Audit Ledger sin límite y en memoria (fix ✅)
**Dónde:** `src/kernel/audit-ledger.ts`. La cadena crecía sin techo (1 bloque por tool call) y `/api/kernel/status` la re-verifica entera en cada poll → leak + degradación. Reinicio = cero trazabilidad.
**Fix:** cap de 2.000 bloques (poda por cabeza, la continuidad de hashes sigue verificable). **Pendiente documentado:** persistir a SQLite para sobrevivir reinicios.

### F-09 · MEDIO — Sesiones de auth sin poda (fix ✅)
**Dónde:** `src/auth.ts`. El Map de sesiones crecía sin límite (7 días de TTL, poda solo al usar el token).
**Fix:** `MAX_SESSIONS=1000` con eviction LRU-por-expiración + poda periódica (10 min, timer unref).

### F-10 · MEDIO — SQL Browser sin readOnly a nivel motor (fix ✅)
**Dónde:** `src/db.ts` `executeReadOnlySqlQuery` — bloqueo por regex de keywords, pero la consulta corría en la conexión de escritura.
**Fix:** conexión dedicada `new DatabaseSync(path, { readOnly: true })` (verificado: `attempt to write a readonly database`), con fallback por feature-detection si el driver no soporta la opción. Defensa en profundidad regex + engine.

### F-11 · BAJO — Misceláneos de robustez (fix ✅)
- `calculateExpression`: cap de 200 caracteres (además del whitelist de caracteres).
- `app.listen` — `AGLAIA_HOST` configurable + warning explícito al bindear `0.0.0.0` sin `AGLAIA_API_KEY` (el default se mantiene por compatibilidad con Cloud Run/containers).
- `docker-compose.yml` montaba `./claws_data.db` (nombre muerto de la era "Claws"; la base real es `aglaia_data.db` y Docker crearía un directorio roto). Ahora `./aglaia-data:/app/data` + `AGLAIA_DB_DIR=/app/data` (variable nueva en `db.ts`).
- Dockerfile: `npm ci` (reproducible) y sin `python3/make/g++` (ya no se compila sqlite3).

### F-12 · BAJO — `sqlite3` muerto en package.json (fix ✅)
`db.ts` usa `node:sqlite` desde la migración del 2026-12-19; `sqlite3@6.0.1` + `@types/sqlite3` quedaban como peso muerto que además forzaba node-gyp en instalaciones. Eliminados de `package.json` + lockfile regenerado.

### F-13 · BAJO — Lockfiles duplicados (fix ✅)
`bun.lock` (108 KB) eliminado; `package-lock.json` es la fuente única (la CI usa `npm ci`). Si se usa Bun en local, se regenera con `bun install` (y se excluye de CI).

### F-14 · INFO — Pendiente consciente (NO fixeado aquí)
1. **Partir `server.ts`** (~1.880 líneas) en routers por dominio (auth/kernel/healers/models/chat) y `App.tsx` (96 KB) — refactor de riesgo, mejor en PR dedicado.
2. **Rate limiting** para `/api/chat`, `/api/speak`, `/api/tools/execute` — el login ya lo tiene; para el resto conviene `express-rate-limit` o token-bucket propio con exención de loopback (los fetch internos). Pospuesto para no arriesgar falsos positivos con proxies.
3. **Persistir el Audit Ledger** en SQLite (hash-chain por bloques con ancla previa) para sobrevivir reinicios.
4. **TTS/webhook simulation** (`/api/speak`, `/api/simulate-webhook`) carecen de límite de tamaño del input.
5. `/api/logs/seed` inyecta telemetría FICTICIA en la base real (label `sample_seed`); es opt-in por llamada, pero conviene etiquetarla visualmente en los dashboards para no mezclar demo con realidad.
6. La UI `SimulationPlatform`/`OrbiterPlayground` siguen siendo simulaciones declaradas (correcto y etiquetado; no es deuda, es feature).

## 2. Verificación final (en vivo, esta rama)

- `npx tsc --noEmit` → 0 errores.
- `npx vitest run` → **150/150** (121 previos + 29 nuevos: downgrade/consent 6, redacción 4, SSRF 12, handlers 9).
- `npm run build` → OK (`dist/server.cjs` 289 KB).
- Servidor levantado con `AGLAIA_API_KEY` + `AGLAIA_REAL_HANDLERS=1`:
  - bypass `sensitivity:"PUBLIC"` → 403 POLICY_BLOCKED (antes 200),
  - `compactDatabase` sin confirmación → 403 "Riesgo ALTO requiere consentimiento explícito" (antes auto-aprobada),
  - `desktop.fs.read` / `listDirectory` → contenido real del workspace (antes "Unsupported tool"),
  - `GET /api/models/manifest?url=http://169.254.169.254/...` → "host privado bloqueado por seguridad SSRF".

## 3. Variables de entorno nuevas

| Variable | Default | Efecto |
| --- | --- | --- |
| `AGLAIA_TELEGRAM_ALLOWED_CHATS` | (vacío = acepta todos, con warning) | IDs de chat autorizados en el bridge |
| `AGLAIA_AUTOAPPROVE_HIGH_RISK` | (vacío = requiere confirmación) | `1` restaura auto-aprobación de riesgo alto |
| `AGLAIA_ALLOW_PRIVATE_MODEL_HOSTS` | (vacío = hosts públicos only) | `1` permite hosts privados en descargas de modelos (labs) |
| `AGLAIA_HOST` | `0.0.0.0` | Dirección de bind (`127.0.0.1` para modo local privado) |
| `AGLAIA_WORKSPACE_DIR` | `<cwd>/aglaia-workspace` | Raíz sandboxeada para handlers fs/terminal |
| `AGLAIA_DB_DIR` | `<cwd>` | Directorio de `aglaia_data.db` (compose lo monta en `/app/data`) |

## 4. Mapa de riesgos restante (post-fix)

- **RCE por handlers reales**: mitigado en capas (guard risk-alto exige consentimiento + opt-in `AGLAIA_REAL_HANDLERS=1` + deny-list destructiva + env sanitizado + timeout 60s + cwd sandboxeado). Queda la superficie obvia de que quien controle el host ya controla todo — fuera de alcance de la app.
- **Trust Engine acumulativo**: con suficiente historial de éxito una tool puede llegar a auto-aprobarse (`shouldAutoApprove`). Es diseño intencional, pero conviene revisar que las tools de riesgo alto no alcancen ese umbral sin consentimiento explícito adicional (el nuevo gate de riesgo alto lo impide salvo env).
- **Rate limiting** y **split de server.ts** siguen siendo los dos refactors de mayor valor pendientes.
