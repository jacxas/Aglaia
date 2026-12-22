# Fase 4 (nueva) — Dashboard del Kernel + electron-updater v2

**Estado**: implementada y verificada (tsc, 209/209 tests, build vite+esbuild, smoke en vivo).
**Principio rector**: cero teatro — cada número que muestra el panel viene de una API real
del kernel o de la infraestructura; si algo no puede medirse, muestra `—` o `0`.

## A. Dashboard del kernel (GET /api/dashboard)

Un único endpoint agrega el estado completo del sistema leyendo **solo APIs reales**:

| Fuente real | Qué alimenta |
|---|---|
| `globalAuditLedger.getChain()` | `kernel.audit` (bloques, hash actual, verificación de la cadena) y misiones finales (`MISSION_COMPLETED`/`MISSION_HALTED`/`MISSION_FAILED` del payload) |
| `kernelStatus()` | `kernel.orb` (estado/material del orbe real) |
| `globalTrustEngine.getToolReputations()` | `trust.topTools` (top 6 por llamadas, con ✓/✗ y latencia media) |
| `globalToolRegistryV2.exportInventory()` | `tools.total` / `tools.byAgent` |
| `getLlmStatus()` / `getTelegramStatus()` | `llm` / `telegram` (incluye `configured:false` honesto sin API key) |
| `localEngine.getStatus()` | `engine` (llama-server: puerto, binario, estado) |
| `dbService.getDatabaseStats()` | `database` (SQLite: tamaño, auto-vacuum, fragmentación, registros) |
| Estado de ambos healers + `HEALERS_ENABLED` | `healers` |

### Piezas

- `src/server/routes/dashboard.ts` — `buildDashboardSnapshot()` (pure, testeable) +
  `registerDashboardRoutes(app, { toolsRateLimit, healersEnabled })`, montado en
  `server.ts` (composition root) con el mismo rate limiter que las tools.
- `src/server/routes/dashboard.test.ts` — 2 tests: estructura completa del snapshot
  (con eventos MISSION_* sembrados en el ledger) y conteo completed/halted/failed.
- `src/components/KernelDashboard.tsx` — panel React que consulta
  `/api/dashboard` cada 20 s (con botón de refresco manual), estilos Tailwind inline
  coherentes con `ServerMetricsCard` (tema claro/oscuro), montado en `App.tsx`
  debajo del `RealKernelPanel`.

### Smoke en vivo (sin IA, sin Telegram, sin engine — estado honesto)

```
version 0.1.1 · node v22.22.3 · audit 1 bloque ✓ verify.valid=true
missions 0/0/0 · tools total 15 (System 15) · llm configured:false
telegram enabled:false · engine binaryExists:false · SQLite sizeBytes 4096
healers.enabled:false (deshabilitados por diseño)
```

## B. electron-updater v2 (CABLEADO)

`electron-updater` entra como devDependency y se **embebe en el bundle**
(`build:electron` lo inlinea en `electron/dist/main.cjs`; solo `electron` queda
externo). No se instaló `electron` en devDeps (~110 MB evitados): el tipado del
updater es local y `lint:electron` mantiene exactamente los mismos 7 errores
pre-existentes por falta de tipos del runtime (documentados en
`docs/ELECTRON-DESKTOP.md`).

Comportamiento (`electron/main.ts` → `setupAutoUpdater()`, tras `createWindow()`):

- Solo en **app empaquetada** (`app.isPackaged`); en dev no-op.
- Feed: GitHub Releases vía la config `publish` de `electron-builder.yml`
  (el empaquetado genera `app-update.yml` dentro del instalador).
- `autoDownload: true` + `autoInstallOnAppQuit: true` → descarga silenciosa,
  instalación al cerrar la app. Check inicial + reintento cada 6 h.
- El renderer puede enterarse con `window.aglaiaDesktop.onUpdateDownloaded(cb)`
  (evento IPC `aglaia://update-downloaded`), expuesto en `preload.ts` y tipado
  en `aglaia-desktop.d.ts`.
- Próximo release para probarlo de punta a punta: subir a `0.1.2` + tag `v0.1.2`
  (el workflow exige tag == versión), instalar `0.1.1` y ver el auto-update.

## Verificación

- `npx tsc --noEmit` ✓ · `npx vitest run` → **209/209** (25 archivos) ✓
- `npm run build` (vite + esbuild server) ✓ · `npm run build:electron`
  (updater presente en `electron/dist/main.cjs`) ✓
- `npm run lint:electron` → 7 errores, idénticos a los pre-existentes (ninguno nuevo) ✓
- Smoke en vivo del endpoint con el server real ✓
