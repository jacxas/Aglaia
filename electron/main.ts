/**
 * Aglaia — proceso principal de Electron (empaquetado comercial).
 *
 * Arquitectura:
 *   - El servidor Express compilado (dist/electron-server.cjs, bundle esbuild
 *     autocontenido con las dependencias INLINADAS) se importa DENTRO del
 *     proceso principal: un solo proceso Node, sin subproceso externo ni
 *     conflicto de puertos, y el instalador no necesita node_modules.
 *   - Todos los datos escribibles (SQLite, espejo JSON, workspace, modelos
 *     .gguf, estado de healers) viven en app.getPath('userData'):
 *     %APPDATA%\Aglaia (Windows), ~/Library/Application Support/Aglaia (macOS),
 *     ~/.config/Aglaia (Linux). El directorio de instalación queda read-only.
 *   - Los secretos que el usuario ingresa desde la UI (API keys, token de
 *     Telegram, Sello del Creador) se cifran con safeStorage del SO
 *     (DPAPI/Keychain/libsecret) y NUNCA viajan a un .env en texto plano.
 *   - El binario llama-server se sirve desde resources/bin (extraResources,
 *     fuera del asar: Windows no puede ejecutar binarios dentro de un .asar).
 *
 * Requisito: Electron ≥ 35 (embarca Node 22.14+, necesario para node:sqlite,
 * que src/db.ts usa como motor de persistencia).
 */
import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const nodeRequire = createRequire(__filename);

// ─────────────────────────────────────────────────────────────────────────────
// Estado del proceso
// ─────────────────────────────────────────────────────────────────────────────
let mainWindow: BrowserWindow | null = null;
let serverPort = 0;
let enginePort = 0;

/** El bundle autocontenido del servidor (dist/electron-server.cjs, esbuild
 *  con express/@google/genai/dotenv INLINADOS — sin node_modules) se resuelve
 *  en runtime: jamás se bundlea aquí (quedaría duplicado). */
function loadServerBundle(): void {
  const serverEntry = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist', 'electron-server.cjs')
    : path.join(app.getAppPath(), 'dist', 'electron-server.cjs');
  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `No se encontró el bundle del servidor: ${serverEntry}. ` +
      'Ejecutá "npm run electron:build" antes de "npm run electron:start".'
    );
  }
  nodeRequire(serverEntry);
}

// ─────────────────────────────────────────────────────────────────────────────
// Puerto libre: el SO asigna un puerto efímero (listen(0)) y lo liberamos;
// la ventana del race es despreciable en una app de escritorio local.
// ─────────────────────────────────────────────────────────────────────────────
function pickFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error('Sin puerto libre'))));
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Bóveda de secretos (safeStorage) → userData/aglaia-settings.json
// Cada clave del mapa se traduce a su variable de entorno del servidor.
// ─────────────────────────────────────────────────────────────────────────────
const SETTINGS_ENV_MAP: Record<string, string> = {
  geminiApiKey: 'GEMINI_API_KEY',
  aglaiaApiKey: 'AGLAIA_API_KEY',
  creatorKey: 'AGLAIA_CREATOR_KEY',
  creatorName: 'AGLAIA_CREATOR_NAME',
  creatorChatId: 'AGLAIA_CREATOR_CHAT_ID',
  creatorUnrestricted: 'AGLAIA_CREATOR_UNRESTRICTED',
  telegramBotToken: 'TELEGRAM_BOT_TOKEN',
  telegramAllowedChats: 'AGLAIA_TELEGRAM_ALLOWED_CHATS',
  llmProvider: 'LLM_PROVIDER',
  llmBaseUrl: 'LLM_BASE_URL',
  llmModel: 'LLM_MODEL',
  embeddingModel: 'LLM_EMBEDDING_MODEL',
  realHandlers: 'AGLAIA_REAL_HANDLERS',
  modelManifestUrl: 'MODEL_MANIFEST_URL',
};

interface SettingsFile {
  encrypted: boolean;
  payload: string;
}

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'aglaia-settings.json');
}

function readSettings(): Record<string, string> {
  const file = settingsFile();
  if (!fs.existsSync(file)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as SettingsFile;
    if (raw.encrypted) {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('safeStorage no disponible para descifrar la bóveda');
      }
      const plain = safeStorage.decryptString(Buffer.from(raw.payload, 'base64'));
      return JSON.parse(plain);
    }
    return JSON.parse(raw.payload);
  } catch (err) {
    console.error('[aglaia] bóveda ilegible (se ignora y continúa):', err);
    return {};
  }
}

function writeSettings(partial: Record<string, string>): void {
  const merged = { ...readSettings(), ...partial };
  for (const key of Object.keys(partial)) {
    if (partial[key] === '') delete merged[key]; // vaciar valor = borrar clave
  }
  const json = JSON.stringify(merged, null, 2);
  if (safeStorage.isEncryptionAvailable()) {
    const cipher = safeStorage.encryptString(json);
    const blob: SettingsFile = { encrypted: true, payload: cipher.toString('base64') };
    fs.writeFileSync(settingsFile(), JSON.stringify(blob, null, 2), 'utf8');
  } else {
    // Linux sin keyring (libsecret ausente): fallback plano marcado como tal.
    const blob: SettingsFile = { encrypted: false, payload: json };
    fs.writeFileSync(settingsFile(), JSON.stringify(blob, null, 2), 'utf8');
    console.warn('[aglaia] safeStorage no disponible: secretos guardados SIN cifrar en', settingsFile());
  }
  // Hardening (auditoría 2026-12-21): la bóveda es solo del usuario — el
  // fallback plano sin keyring jamás debe quedar legible para el grupo/otros.
  fs.chmodSync(settingsFile(), 0o600);
}

function applySettingsToEnv(settings: Record<string, string>): void {
  for (const [settingKey, envName] of Object.entries(SETTINGS_ENV_MAP)) {
    const value = settings[settingKey]?.trim();
    if (value) process.env[envName] = value;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Cableado de rutas de datos (userData) + recursos empaquetados
// ─────────────────────────────────────────────────────────────────────────────
function configureRuntimeEnv(): { userData: string; modelsDir: string; workspaceDir: string } {
  const userData = app.getPath('userData');
  const modelsDir = path.join(userData, 'models');
  const workspaceDir = path.join(userData, 'workspace');

  fs.mkdirSync(modelsDir, { recursive: true });
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(path.join(userData, 'data'), { recursive: true });

  // El servidor resuelve la mayoría de rutas contra cwd (aglaia_data.json,
  // data/ de healers, ./bin por defecto): mudar el cwd a userData los lleva
  // todos al perfil de usuario de una sola vez.
  process.chdir(userData);

  process.env.NODE_ENV = 'production';
  process.env.AGLAIA_HOST = '127.0.0.1'; // jamás exponer la consola a la red
  process.env.PORT = String(serverPort);
  process.env.LOCAL_ENGINE_PORT = String(enginePort);
  process.env.AGLAIA_DB_DIR = userData;
  process.env.AGLAIA_WORKSPACE_DIR = workspaceDir;
  process.env.MODELS_DIR = modelsDir;

  // Assets del frontend: el server sirve cwd/dist (ruta cwd-relativa), así
  // que sincronizamos una copia real de los assets a userData/dist (sin
  // symlink: idempotente, sin permisos especiales, funciona igual en
  // Windows/macOS/Linux). El origen es app.asar.unpacked/dist en producción.
  const realDistDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist')
    : path.join(app.getAppPath(), 'dist');
  syncStaticDist(realDistDir);

  // Binario llama-server: extraResources/bin en producción; ./bin en dev.
  if (app.isPackaged) {
    const engineBin = path.join(
      process.resourcesPath, 'bin',
      process.platform === 'win32' ? 'llama-server.exe' : 'llama-server',
    );
    if (fs.existsSync(engineBin)) process.env.LOCAL_ENGINE_BIN = engineBin;
  }

  return { userData, modelsDir, workspaceDir };
}

/** Copia los assets del frontend a userData/dist. El servidor (que resuelve
 *  express.static contra cwd/dist) encuentra así la UI aunque el cwd sea
 *  userData. Idempotente: re-copia en cada arranque (~1.5 MB, decenas de ms). */
function syncStaticDist(realDistDir: string): void {
  if (!fs.existsSync(realDistDir)) {
    throw new Error(
      `No se encontraron los assets del frontend: ${realDistDir}. ` +
      'Ejecutá "npm run electron:build" antes de "npm run electron:start".'
    );
  }
  fs.cpSync(realDistDir, path.join(app.getPath('userData'), 'dist'), {
    recursive: true,
    force: true,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Ventana
// ─────────────────────────────────────────────────────────────────────────────
async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Aglaia',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Links externos (documentación, Hugging Face, pasarela de pagos…) al
  // navegador del sistema: la ventana de Aglaia solo sirve la consola local.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  await mainWindow.loadURL(`http://127.0.0.1:${serverPort}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// IPC expuesto al renderer vía preload (window.aglaiaDesktop)
// ─────────────────────────────────────────────────────────────────────────────
function registerIpc(paths: { userData: string; modelsDir: string; workspaceDir: string }): void {
  ipcMain.handle('aglaia:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    port: serverPort,
    enginePort,
    platform: process.platform,
    isPackaged: app.isPackaged,
    ...paths,
  }));
  ipcMain.handle('aglaia:encryption-available', () => safeStorage.isEncryptionAvailable());
  // Nunca se devuelven los valores, solo qué claves están configuradas.
  ipcMain.handle('aglaia:settings-configured', () => {
    const settings = readSettings();
    return Object.keys(SETTINGS_ENV_MAP).reduce<Record<string, boolean>>((acc, key) => {
      acc[key] = Boolean(settings[key]?.trim());
      return acc;
    }, {});
  });
  ipcMain.handle('aglaia:settings-save', (_evt, partial: unknown) => {
    if (!partial || typeof partial !== 'object' || Array.isArray(partial)) {
      throw new Error('payload inválido');
    }
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(partial as Record<string, unknown>)) {
      if (key in SETTINGS_ENV_MAP && typeof value === 'string') clean[key] = value;
    }
    writeSettings(clean);
    applySettingsToEnv(readSettings());
    return true;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Actualizaciones automáticas (v2 — CABLEADO): electron-updater va embebido en
// el bundle (esbuild lo inlinea; solo 'electron' queda externo) y consulta los
// GitHub Releases (config publish de electron-builder.yml → app-update.yml que
// genera el empaquetado). Solo activo en app EMPAQUETADA: en dev no hay nada
// que actualizar y una corrida local no debe golpear la API de releases.
// Comportamiento: descarga silenciosa + instalación al cerrar la app; el
// renderer recibe 'aglaia://update-downloaded' vía preload (onUpdateDownloaded).
// ─────────────────────────────────────────────────────────────────────────────
function setupAutoUpdater(): void {
  if (!app.isPackaged) return;
  // Tipado local mínimo: lint:electron funciona sin instalar los tipos de
  // electron (ver docs/ELECTRON-DESKTOP.md). Si un dev instala electron para
  // tipos completos, los reales tienen precedencia.
  let updater: {
    autoDownload: boolean;
    autoInstallOnAppQuit: boolean;
    on(ev: string, cb: (info: { version?: string; message?: string }) => void): unknown;
    checkForUpdates(): Promise<unknown>;
  };
  try {
    updater = require('electron-updater').autoUpdater;
  } catch (err: any) {
    console.warn('[aglaia] electron-updater no pudo cargarse del bundle:', err?.message);
    return;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-downloaded', (info) => {
    console.log('[aglaia] actualización descargada:', info?.version ?? '?', '— se instalará al cerrar.');
    mainWindow?.webContents.send('aglaia://update-downloaded', { version: info?.version });
  });
  updater.on('error', (err) => {
    console.warn('[aglaia] updater:', err?.message || err);
  });
  const check = () => {
    updater
      .checkForUpdates()
      .catch((err) => console.warn('[aglaia] checkForUpdates:', err?.message || err));
  };
  check();
  setInterval(check, 6 * 60 * 60 * 1000); // cada 6h
}

// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      serverPort = await pickFreePort();
      enginePort = await pickFreePort();

      applySettingsToEnv(readSettings()); // secretos → env ANTES de require(server)
      const paths = configureRuntimeEnv();

      // Versión real del ejecutable para el servidor (dashboard/título de la
      // UI): el cwd es userData en la app empaquetada, así que el servidor no
      // puede leer package.json del cwd (bug "vdev" de la 0.1.4).
      process.env.AGLAIA_APP_VERSION = app.getVersion();

      loadServerBundle(); // Express arranca y escucha en 127.0.0.1:serverPort
      registerIpc(paths);

      await createWindow();
      setupAutoUpdater();

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) void createWindow();
      });
    } catch (err) {
      console.error('[aglaia] arranque fallido:', err);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  // Apagado limpio del motor local (llama-server es hijo de este proceso).
  app.on('before-quit', () => {
    if (!serverPort) return;
    try {
      const req = http.request({ method: 'POST', host: '127.0.0.1', port: serverPort, path: '/api/engine/stop' });
      req.on('error', () => undefined);
      req.end();
    } catch { /* best-effort */ }
  });

  process.on('uncaughtException', (err) => {
    console.error('[aglaia] excepción no capturada:', err);
  });
}
