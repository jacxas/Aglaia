# ELECTRON — Aglaia como app de escritorio comercial

Empaquetado de Aglaia como instalador nativo (`.exe` NSIS / `.dmg` /
`.AppImage`) para distribución a terceros. El servidor Express compilado corre
**dentro** del proceso principal de Electron: un solo proceso Node, sin
terminal, sin `npm start`, sin conflictos de puertos.

## 1. Arquitectura

| Componente | Desarrollo (`npm run dev`) | Producción (Electron empaquetado) |
| --- | --- | --- |
| Interfaz (UI) | Vite middleware en :3000 | `dist/` servido por Express desde `userData/dist` (copia idempotente) |
| Backend | `tsx server.ts` proceso aparte | `dist/electron-server.cjs` (bundle **autocontenido**: express/`@google/genai`/dotenv inlinados) **importado en `electron/main.ts`** — mismo proceso, **sin node_modules** |
| Puerto | fijo (3000/3001) | asignado por el SO (`listen(0)`) → imposible colisionar |
| SQLite + espejo JSON | `cwd/` | `userData/` → `%APPDATA%\Aglaia` / `~/Library/Application Support/Aglaia` / `~/.config/Aglaia` |
| Modelos `.gguf` | `./models` | `userData/models` (descargados al primer arranque, jamás dentro del instalador) |
| Workspace fs/terminal | `./aglaia-workspace` | `userData/workspace` |
| Binario llama-server | `./bin/` | `resources/bin/` (`extraResources`, **fuera del asar**) |
| Secretos | `.env` (texto plano) | bóveda `safeStorage` del SO (DPAPI / Keychain / libsecret) |
| Actualizaciones | manual | GitHub Releases (auto-parcheo en v2) |

Decisiones clave:

- **Node 22 embebido**: Electron ≥ 35 embarca Node 22.14+, requisito de
  `node:sqlite` (`src/db.ts`). `electron:start` y `electron-builder.yml` fijan
  Electron `45.8.2`; el empaquetado no depende de tener Electron instalado en
  `node_modules`.
- **cwd = userData**: `electron/main.ts` hace `process.chdir(userData)` antes
  de importar el bundle, así todas las rutas `cwd`-relativas del servidor
  (espejo JSON, estado de healers, `./bin` por defecto) caen en el perfil de
  usuario y el directorio de instalación queda read-only.
- **Assets en `userData/dist`**: el servidor resuelve `express.static` contra
  `cwd/dist`; como el cwd pasa a ser userData, `electron/main.ts` copia los
  assets a `userData/dist` en cada arranque (`fs.cpSync`, idempotente, ~1.5 MB,
  sin symlinks ni permisos especiales). El origen es `app.asar.unpacked/dist`
  (`asarUnpack: dist/**`).
- **Un solo proceso y sin node_modules**: `npm run build:electron` genera
  `dist/electron-server.cjs` con esbuild inlinando todas las dependencias
  runtime (solo `vite` queda externo y nunca se carga: el main fuerza
  `NODE_ENV=production`). Probado arrancando en un directorio sin
  `node_modules`.

## 2. Flujo de arranque (`electron/main.ts`)

1. `app.requestSingleInstanceLock()` — una sola instancia; segunda apertura enfoca la ventana.
2. `pickFreePort()` × 2 — puerto del servidor Express y del motor local (`LOCAL_ENGINE_PORT`).
3. Bóveda `userData/aglaia-settings.json` → descifrada con `safeStorage` → secretos a `process.env` (GEMINI/AGLAIA keys, token de Telegram, Sello del Creador…).
4. `configureRuntimeEnv()` — chdir a `userData`, `NODE_ENV=production`, `AGLAIA_HOST=127.0.0.1` (jamás expuesto a la red), rutas de datos, copia de assets a `userData/dist`, `LOCAL_ENGINE_BIN` desde `resources/bin`.
5. `require(dist/electron-server.cjs)` — Express escucha en `127.0.0.1:<puerto>` y levanta el puente Telegram.
6. Ventana `BrowserWindow` con `contextIsolation`, `sandbox: true`, preload mínimo → `loadURL(127.0.0.1:<puerto>)`.
7. Links externos → navegador del sistema (`setWindowOpenHandler`).
8. `before-quit` → `POST /api/engine/stop` (apagado limpio de llama-server).
9. Actualizaciones automáticas → **v2** (ver §6): hoy cada release de GitHub
   entrega el instalador (`publish` ya configurado en `electron-builder.yml`).

## 3. Secretos con `safeStorage`

El preload (`electron/preload.ts`) expone `window.aglaiaDesktop` (única
superficie del renderer, sin Node):

| Método | Función |
| --- | --- |
| `getInfo()` | versión, puertos reales, rutas userData/models/workspace |
| `isEncryptionAvailable()` | ¿el SO ofrece keyring? (Linux sin libsecret → fallback plano avisado) |
| `getSettingsConfigured()` | qué claves están configuradas — **sin devolver valores** |
| `saveSettings(partial)` | guarda y re-cifra; cadena vacía borra la clave |

Claves soportadas: `geminiApiKey`, `aglaiaApiKey`, `creatorKey`,
`creatorName`, `creatorChatId`, `creatorUnrestricted`, `telegramBotToken`,
`telegramAllowedChats`, `llmProvider`, `llmBaseUrl`, `llmModel`,
`embeddingModel`, `realHandlers`, `modelManifestUrl`.

Alternativa 100 % compatible: un `.env` en `userData/` sigue funcionando
(`dotenv` lo lee tras el chdir) para quien prefiera texto plano.

## 4. Comandos

El toolchain Electron NO vive en `package.json` (así el lockfile y el `npm ci`
de Docker/CI quedan intactos): se ejecuta vía `npx` con versión fijada.

```bash
npm run electron:build    # vite build + esbuild server autocontenido + esbuild electron → dist/ + electron/dist/
npm run electron:start    # npx electron@45.8.2 . — prueba la app en local (modo producción)
npm run electron:dist     # npx electron-builder@26.18.0 → release/Aglaia-Setup-x.y.z.exe / .dmg / .AppImage
npm run lint:electron     # tsc estricto para electron/ — requiere una vez: npm i -D electron electron-updater
```

Opcional para desarrollo del main/preload (types + autocompletado):

```bash
npm i -D electron electron-updater          # no altera el instalador (node_modules excluido)
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm i -D electron   # solo types, sin binario de ~100 MB
```

Antes de `electron:dist`: colocar el binario `llama-server` de la **plataforma
objetivo** en `bin/` (ver `bin/README.md`). Un binario por plataforma: generá
el instalador en esa plataforma o con matrices CI (`windows-latest`,
`macos-latest`, `ubuntu-latest`).

## 5. Distribución comercial

- **Instalador de Windows**: al publicar un GitHub Release con una etiqueta
  `v*` (por ejemplo, `v0.1.1`, que debe coincidir con `package.json`), la
  workflow `Windows Installer` compila en `windows-latest` y adjunta
  `Aglaia-Setup-<versión>.exe` al mismo Release. El `.exe` no se genera con
  `npm run dev`; se descarga desde la sección **Releases** del repositorio.
- **Actualizaciones automáticas (CABLEADAS)**: `electron-updater` va embebido
  en el bundle (`esbuild` lo inlinea en `electron/dist/main.cjs`; solo
  `electron` queda externo). En app empaquetada: descarga silenciosa desde los
  GitHub Releases (feed `app-update.yml` que genera el empaquetado) e
  instalación al cerrar la app (`autoInstallOnAppQuit`). El renderer recibe
  `aglaia://update-downloaded` vía `window.aglaiaDesktop.onUpdateDownloaded()`.
  En desarrollo no hace nada (`app.isPackaged` false). Para auto-instalación
  inmediata con prompt UI, escuchar ese evento desde el renderer en un PR
  futuro.
- **Firma de código**: sin firma, Windows muestra SmartScreen y macOS
  Gatekeeper. Para volumen comercial definí `CSC_LINK`/`CSC_KEY_PASSWORD`
  (Apple Developer ID) y un certificado de firma de Windows; `mac.identity: null`
  está intencionalmente desactivado hasta tener certificado.
- **Modelos `.gguf`**: jamás dentro del instalador (1.5–4 GB). `modelLoader.ts`
  ya descarga por bloques con SHA-256 a `userData/models`; el manifiesto
  (`MODEL_MANIFEST_URL`) es tu canal de distribución de modelos.
- **Datos por usuario**: desinstalar no borra `userData`
  (`deleteAppDataOnUninstall: false`).

## 6. Roadmap SaaS (siguientes pasos)

1. **Rate limiting** — `express-rate-limit` sobre `/api/chat` y
   `/api/creator/present` (fuerza bruta / abuso de tokens).
2. **Multiusuario** — migrar el esquema de sesiones SQLite a registro/login
   con cuotas separadas de las prerrogativas del Creador.
3. **Monetización** — backend proxy en la nube para el plan Pro (la app apunta
   `LLM_BASE_URL` a tu proxy con licencia validada), Mercado Pago/Stripe para
   suscripciones; modo local `llama-server`/BYOK como plan gratuito.
4. **Onboarding guiado** — selector de modelos por RAM detectada
   (`os.totalmem()`) en `LocalEnginePanel.tsx`: 1B–3B para 4–8 GB, 7B–8B para
   equipos con más memoria.
5. **electron-updater** — auto-parcheo silencioso contra GitHub Releases
   (config `publish` ya lista en `electron-builder.yml`).
