# AUDITORÍA ELECTRON — App de escritorio comercial (post-merge 2026-12-21)

Auditoría de verificación y seguridad sobre `main` después de fusionar el
empaquetado Electron (PR #27, commit `48903df` + fix voseo `5081f0c`).
Alcance: `electron/main.ts`, `electron/preload.ts`, `electron-builder.yml`,
`tsconfig.electron.json`, scripts `electron:*` de `package.json`,
`bin/README.md`, `docs/SETUP.md`, `docs/ELECTRON-DESKTOP.md` y su
integración con un `server.ts` **prístino** (0 líneas modificadas).

## 1. Verificación técnica sobre `main` fusionada

| Verificación | Resultado |
| --- | --- |
| `npm run lint` (tsc raíz) | ✅ limpio |
| `npm run lint:electron` (tsc estricto electron/) | ✅ limpio |
| `npm test` (vitest) | ✅ **207/207** (24 archivos) |
| `npm run build` (vite + esbuild server) | ✅ |
| `npm run build:electron` (bundle autocontenido + main + preload) | ✅ (`dist/electron-server.cjs` 3.4 MB, sin require externo salvo builtins) |
| Smoke empaquetado (simulación exacta del boot de `main.ts`) | ✅ UI servida desde `userData/dist`, assets HTTP 200, `binPath` → `userData/bin/llama-server`, API JSON operativa |
| CI del PR #27 (GitHub Actions) | ✅ `build` + `lint-and-test` en verde |
| Lockfile | ✅ intacto (0 cambios de dependencias; `npm ci` de Docker reproducible) |

## 2. Checklist de seguridad del proceso principal

| # | Ítem | Estado |
| --- | --- | --- |
| 1 | `contextIsolation: true` + `sandbox: true` + `nodeIntegration: false` en `BrowserWindow` | ✅ |
| 2 | Superficie IPC mínima; `aglaia:settings-configured` devuelve **solo booleanos**, jamás valores de secretos | ✅ |
| 3 | `aglaia:settings-save` valida payload contra la whitelist `SETTINGS_ENV_MAP` (14 claves) y tipo `string` | ✅ |
| 4 | Secretos cifrados con `safeStorage` (DPAPI/Keychain/libsecret); fallback plano solo en Linux sin keyring, con warning explícito | ✅ |
| 5 | **Bóveda con permiso `0600`** — aplicado en esta auditoría (`fs.chmodSync` tras cada escritura; protege el fallback plano) | ✅ corregido aquí |
| 6 | `AGLAIA_HOST=127.0.0.1` hardcodeado — la consola jamás se expone a la red | ✅ |
| 7 | Puertos efímeros asignados por el SO (`listen(0)`) para server y motor local — sin colisiones | ✅ |
| 8 | Instancia única (`requestSingleInstanceLock` + foco en segunda apertura) | ✅ |
| 9 | Links externos → navegador del sistema (`setWindowOpenHandler` deny + `openExternal`) | ✅ |
| 10 | Apagado limpio del motor local en `before-quit` (`POST /api/engine/stop`) | ✅ |
| 11 | `cwd = userData`: instalación read-only, datos escritibles en perfil de usuario | ✅ |
| 12 | `electron-updater` diferido a v2 (config `publish: github` ya lista en builder) | ✅ documentado |

## 3. Hallazgos

| ID | Severidad | Estado | Detalle |
| --- | --- | --- | --- |
| H1 | Media | **Resuelto en esta auditoría** | La bóveda de secretos se escribía sin permiso explícito: en el fallback plano de Linux quedaba legible por grupo/otros. Fix: `fs.chmodSync(settingsFile(), 0o600)` tras cada escritura. |
| H2 | Baja | Pre-existente, v2 | `express.static(distPath)` sirve `dist/` completo: los bundles `server.cjs`/`electron-server.cjs` y sus sourcemaps quedan descargables por HTTP en despliegues Docker/Electron. No filtra secretos (las claves llegan por env, no viven en el bundle), pero es superficie innecesaria. Recomendación: excluir `*.cjs`/`*.map` del static o mover los bundles fuera de `dist/`. |
| H3 | Media | v2 | La consola servida no define cabeceras CSP. Para distribución comercial añadir Helmet/CSP restringido en `server.ts` (primera modificación justificada del bootstrap). |
| H4 | Alta para SaaS | v2 (roadmap) | Sin rate limiting en `/api/**`: fuerza bruta contra `AGLAIA_API_KEY` y abuso de tokens. `express-rate-limit` sobre `/api/chat` y `/api/creator/present`. |

## 4. Decisiones de diseño consolidadas

1. **`server.ts` prístino**: el arranque empaquetado copia los assets a
   `userData/dist` (`fs.cpSync` idempotente) — el `express.static` cwd-relativo
   existente encuentra la UI sin tocar el bootstrap. Verificado con smoke sin
   `node_modules`.
2. **Toolchain vía `npx` fijado** (`electron@45.8.2`, `electron-builder@26.18.0`):
   el lockfile y el `npm ci` de Docker/CI quedan intactos.
3. **Un solo proceso Node**: el bundle autocontenido se importa en el proceso
   principal — sin subproceso, sin conflicto de puertos.

## 5. Siguientes pasos (v2 — ver `docs/ELECTRON-DESKTOP.md` §6)

1. Rate limiting (`express-rate-limit`) — H4.
2. CSP/Helmet en el server — H3.
3. Exclusión de bundles/sourcemaps del static — H2.
4. `electron-updater` contra GitHub Releases.
5. Multiusuario + monetización (Mercado Pago/Stripe, proxy Pro) + onboarding de modelos por RAM.
