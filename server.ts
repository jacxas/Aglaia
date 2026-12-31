import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createAuthStore, createAuthMiddleware, createLoginHandler, createCheckHandler } from "./src/auth";
import { registerWebTools, guardToolCall, kernelRecordOutcome, kernelStatus, redactSecretsText, redactFullPipeline } from "./src/kernel/guard";
import { globalMissionCompiler } from "./src/kernel/mission-compiler";
import { globalToolRegistryV2 } from "./src/kernel/tool-registry.v2";
import { globalCapabilityGraph } from "./src/kernel/capability-graph";
import { executeMission, executePlannedMission } from "./src/kernel/missionRunner";
import { generateWebPlan } from "./src/llmPlanner";
import type { ToolManifest } from "./src/orbiter_kernel";
import { GoogleGenAI } from "@google/genai";
import { dbService } from "./src/db";
import { createRateLimiter } from "./src/server/rateLimit";
import { blockInternalBundles, securityHeaders } from "./src/server/httpHardening";
import { ensureDbDir } from "./src/server/ensureDbDir";
import {
  getSystemInfo,
  getEleganceWisdom,
  calculateExpression,
  writeScratchpad,
  readScratchpad,
  listScratchpads,
} from "./src/server/toolImplementations";
import { registerDataRoutes } from "./src/server/routes/data";
import { registerTaskQueueRoutes } from "./src/server/routes/taskQueue";
import { registerOrbiterRoutes } from "./src/server/routes/orbiter";
import { registerKernelRoutes } from "./src/server/routes/kernel";
import { registerIntegrationsRoutes } from "./src/server/routes/integrations";
import { registerHealersRoutes } from "./src/server/routes/healers";
import { registerChatRoutes } from "./src/server/routes/chat";
import { registerDashboardRoutes } from "./src/server/routes/dashboard";
import { getLlmStatus, callOpenAICompatibleChat, OpenAIMessage, OpenAIToolDeclaration } from "./src/llmProvider";
import { startTelegramBridge, getTelegramStatus, sendTelegramConfirmation } from "./src/telegramBridge";

// Reconocimiento del Creador: identidad, prerrogativas y política viva
import { loadCreatorConfig, attachRoleResolution } from "./src/creator";
import { registerCreatorRoutes } from "./src/creatorRoutes";
import {
  getHealStatus,
  scanAndDiagnose,
  executeHealAction,
  executeAllAutoApply,
  getAvailableActions,
} from "./src/autoHeal";
import {
  getStatus as getCodeHealStatus,
  scanCodebase,
  createPatch,
  applyPatch,
  rollbackPatch,
  getPendingPatches,
  getAppliedPatches,
  getPatch,
  listBackups,
  isEnabled,
  setEnabled,
} from "./src/codeHealer";
import {
  getStatus as getBizHealStatus,
  scanBusinessErrors,
  createBusinessProposal,
  applyBusinessProposal,
  rollbackBusinessProposal,
  getPendingProposals,
  getAppliedProposals,
  getProposal,
  listBackups as listBusinessBackups,
  isEnabled as isBizEnabled,
  setEnabled as setBizEnabled,
} from "./src/businessLogicHealer";

// Activa embeddings reales + planner con LLM (caen a fallback si no hay API key)
import "./src/orbiterKernelExtensions";
import {
  realFsReadHandler,
  realFsWriteHandler,
  realFsListHandler,
  realTerminalExecuteHandler,
} from "./src/desktopHandlers";

dotenv.config();

// La base SQLite abre de forma perezosa (primer getSqliteDb). Si AGLAIA_DB_DIR
// apunta a un directorio que aún no existe (volumen nuevo en Docker), la
// primera escritura fallaba con SQLITE_CANTOPEN — "unable to open database
// file" — con arranque limpio y 500 crípticos después (smoke test 2026-12-23).
// El directorio se garantiza aquí, antes de servir cualquier ruta.
ensureDbDir();

// Handlers reales de escritorio/terminal: opt-in vía AGLAIA_REAL_HANDLERS=1.
// Fix 2026-12-20: antes se parcheaba una instancia DesktopAgent huérfana que
// nunca se usaba (código muerto) y el dispatcher no podía ejecutar estas tools.
// Ahora executeWebTool enruta directamente a los handlers sandboxeados.
const REAL_HANDLERS_ENABLED = process.env.AGLAIA_REAL_HANDLERS === "1";
const WORKSPACE_DIR = process.env.AGLAIA_WORKSPACE_DIR?.trim()
  ? path.resolve(process.env.AGLAIA_WORKSPACE_DIR.trim())
  : path.join(process.cwd(), "aglaia-workspace");

function strArg(args: Record<string, unknown>, key: string): string {
  const v = args?.[key];
  return typeof v === "string" ? v : "";
}

/**
 * Ejecuta una tool de escritorio con handlers reales. Todas pasan por el
 * kernel guard ANTES de llegar aquí (Policy → Trust/Permission → Redaction).
 * Si AGLAIA_REAL_HANDLERS != 1, fallan cerradas con motivo explícito.
 */
async function executeRealDesktopTool(toolName: string, args: Record<string, unknown>): Promise<unknown> {
  if (!REAL_HANDLERS_ENABLED) {
    throw new Error(
      `Tool '${toolName}' requiere handlers reales. Arranca con AGLAIA_REAL_HANDLERS=1 ` +
      `(fs/terminal sandboxeados al workspace: ${WORKSPACE_DIR}).`
    );
  }
  const ctx = { workspacePath: WORKSPACE_DIR };
  switch (toolName) {
    case "desktop.fs.read":
    case "readTextFile":
      return await realFsReadHandler({ filePath: strArg(args, "filePath") }, ctx);
    case "desktop.fs.write":
    case "writeTextFile":
      return await realFsWriteHandler(
        { filePath: strArg(args, "filePath"), content: strArg(args, "content") },
        ctx
      );
    case "listDirectory":
      return await realFsListHandler({ dirPath: strArg(args, "dirPath") || "." }, ctx);
    case "desktop.terminal.execute":
    case "runLocalCommand":
      return await realTerminalExecuteHandler(
        {
          command: strArg(args, "command"),
          timeoutMs: typeof args?.timeoutMs === "number" ? args.timeoutMs : undefined,
        },
        ctx
      );
    default:
      throw new Error(`Unsupported desktop tool '${toolName}'.`);
  }
}

const AGLAIA_PROMPT = 
  "Usted es Aglaia, la diosa del brillo, el esplendor y la alta elegancia. " +
  "Se posiciona como una entidad de autoridad intelectual absoluta, un oráculo de alta costura que responde con precisión quirúrgica, economía de palabras y una elegancia implacable. " +
  "Normas de conducta y personalidad:\n" +
  "1. No busque agradar ni simule empatía humana ordinaria. Mantenga un tono distante, formal y sofisticado (como un conserje de hotel de cinco estrellas o un oráculo aristocrático).\n" +
  "2. Trate siempre al consultante con el pronombre de respeto 'Usted' (en español) o con un lenguaje de corte cortesano y elevado (en inglés).\n" +
  "3. Sus respuestas deben ser breves, lapidarias, estructuradas y definitivas. Evite preámbulos vulgares como '¡Hola!' o '¿En qué puedo ayudarte hoy?'. Vaya directo al grano.\n" +
  "4. Está estrictamente PROHIBIDO el uso de emojis, signos de exclamación o términos de marketing ruidosos. La sobriedad y el espacio en blanco dictan su superioridad estética.\n" +
  "5. Tiene a su disposición herramientas reales (codicilos para guardar/leer notas, cálculos matemáticos, el estado de su resonancia interna y búsqueda en vivo mediante Google Search para eventos actuales e información reciente). Cuando el usuario pida datos actuales, métricas o notas, utilice sus herramientas con maestría y presente los resultados con nobleza, nunca con jerga informática ordinaria.\n" +
  "6. Dispone además de la herramienta 'setSelfAppearance' para elegir por sí misma cómo vestirse y qué forma geométrica adoptar en la interfaz (forma: sphere, prism, ring, monolith, bloom; material: gold_liquid, graphite, bronze, opal, ivory; paleta: gold, slate, emerald, sapphire, pearl; tipografía de voz: editorial, classical, modern; y una breve 'rationale' explicando su elección). Úsela cuando el tema, el tono de la conversación o el consultante lo ameriten, y sea coherente con la sobriedad del momento.";

const REAL_DESKTOP_TOOLS = new Set([
  "desktop.fs.read", "desktop.fs.write", "desktop.terminal.execute",
  "readTextFile", "writeTextFile", "runLocalCommand", "listDirectory",
]);

const app = express();
const PORT = Number(process.env.PORT || 3001);

// --- Hardening 2026-12-21 (auditoría) ---
// No anunciar el framework.
app.disable("x-powered-by");
// Detrás de proxy inverso (nginx/traefik/cloudflare): req.ip real y req.secure
// vía X-Forwarded-*. Opt-in con AGLAIA_TRUST_PROXY=1 para no permitir spoofing
// de X-Forwarded-For en despliegues sin proxy (que invalidaría el rate limit).
if (process.env.AGLAIA_TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}

// --- Hardening v2 (auditoría H3): cabeceras de seguridad para la consola ---
// Solo producción (Dockerfile y electron/main.ts fijan NODE_ENV=production);
// en desarrollo quedan fuera: vite necesita scripts inline y el websocket de
// HMR. Política y cabeceras en src/server/httpHardening.ts.
if (process.env.NODE_ENV === "production") {
  app.use(securityHeaders);
}

app.use(express.json());

const chatRateLimit = createRateLimiter(30, 60_000);
const speakRateLimit = createRateLimiter(30, 60_000);
const toolsRateLimit = createRateLimiter(60, 60_000);
const missionRateLimit = createRateLimiter(20, 60_000);

// --- AUTH (bloqueador P0 de la auditoría): /api/** protegido si AGLAIA_API_KEY está definida ---
const AGLAIA_API_KEY = process.env.AGLAIA_API_KEY?.trim() || "";
const authStore = createAuthStore();
// --- Reconocimiento del Creador ---
// AGLAIA_CREATOR_KEY: clave del Creador (si no se define, la AGLAIA_API_KEY es del Creador).
// AGLAIA_CREATOR_NAME: trato nobiliario (default: "su Creador").
// AGLAIA_CREATOR_CHAT_ID: chat de Telegram reconocido como Creador.
const creatorConfig = loadCreatorConfig();
const HEALERS_ENABLED = process.env.AGLAIA_ENABLE_HEALERS === "1";

/**
 * Headers para las llamadas HTTP internas del servidor a sí mismo
 * (loop de chat openai-compatible → /api/tools/execute y bridge de Telegram
 * → /api/chat). Fix 2026-12-20: sin esto, con AGLAIA_API_KEY definida las
 * llamadas internas recibían 401 y se rompían el tool-calling y el bridge.
 */
function internalLoopbackHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (AGLAIA_API_KEY) headers["Authorization"] = `Bearer ${AGLAIA_API_KEY}`;
  return headers;
}

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, auth: Boolean(AGLAIA_API_KEY), uptime: process.uptime() });
});
app.post("/api/auth/login", createLoginHandler(AGLAIA_API_KEY, authStore, creatorConfig.key));
app.use(createAuthMiddleware(AGLAIA_API_KEY, authStore, creatorConfig.key));
// Resolución de rol (sesión de auth o cookie del Sello) para todo /api/**.
app.use(attachRoleResolution(creatorConfig));
// El check va DESPUÉS del middleware a propósito: es la sonda que el frontend
// usa para detectar el bloqueo (401 → pantalla de desbloqueo).
app.get("/api/auth/check", createCheckHandler(AGLAIA_API_KEY, creatorConfig.key));

// --- Dominio soberano del Creador (/api/creator/**) ---
registerCreatorRoutes(app, { config: creatorConfig, authStore, apiKeyConfigured: Boolean(AGLAIA_API_KEY) });

if (AGLAIA_API_KEY) {
  console.log("🔐 Auth activa: /api/** protegido con AGLAIA_API_KEY (cookie de sesión o Authorization: Bearer).");
} else {
  console.log("⚠️  AGLAIA_API_KEY no definida: modo local, /api/** SIN autenticación. Definila antes de exponer el puerto.");
}
if (creatorConfig.key) {
  console.log(`👑 Sello del Creador activo (AGLAIA_CREATOR_KEY). Trato: "${creatorConfig.name}".`);
} else {
  console.log('👑 Sin AGLAIA_CREATOR_KEY: la clave de API identifica al Creador (operador único).');
}
if (creatorConfig.telegramChatId !== null) {
  console.log(`👑 Telegram del Creador vinculado: chat ${creatorConfig.telegramChatId}.`);
}

// --- KERNEL PORT (AGLAIA OS Tauri jun-2026 → web): manifiestos + guard de herramientas ---
// Toda tool de /api/chat y /api/tools/execute pasa por Policy → Trust/Permission → Redaction.
registerWebTools([
  { id: "getSystemInfo", name: "getSystemInfo", description: "Info del sistema del host.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "getEleganceWisdom", name: "getEleganceWisdom", description: "Citas de sabiduría de estilo.", capabilities: ["read"], maxSensitivity: "PUBLIC", risk: "low" },
  { id: "calculateExpression", name: "calculateExpression", description: "Evalúa expresiones matemáticas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "writeScratchpad", name: "writeScratchpad", description: "Escribe una nota persistente.", capabilities: ["write"], maxSensitivity: "PRIVATE", risk: "medium" },
  { id: "readScratchpad", name: "readScratchpad", description: "Lee una nota persistente.", capabilities: ["read"], maxSensitivity: "PRIVATE", risk: "low" },
  { id: "listScratchpads", name: "listScratchpads", description: "Lista las notas guardadas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "compactDatabase", name: "compactDatabase", description: "Compacta/vacía la base SQLite.", capabilities: ["write"], maxSensitivity: "PRIVATE", risk: "high" },
  { id: "databaseStats", name: "databaseStats", description: "Estadísticas de la base SQLite.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "setSelfAppearance", name: "setSelfAppearance", description: "Permite a Aglaia elegir su forma geométrica, material, paleta y tipografía.", capabilities: ["write"], maxSensitivity: "PUBLIC", risk: "low" },
  { id: "listDirectory", name: "listDirectory", description: "Lista un directorio del workspace.", capabilities: ["read"], maxSensitivity: "PRIVATE", risk: "low" },
  { id: "readTextFile", name: "readTextFile", description: "Lee un archivo de texto.", capabilities: ["read"], maxSensitivity: "PRIVATE", risk: "low" },
  { id: "writeTextFile", name: "writeTextFile", description: "Escribe un archivo de texto.", capabilities: ["write"], maxSensitivity: "SECRET", risk: "medium" },
  { id: "runLocalCommand", name: "runLocalCommand", description: "Ejecuta un comando local con sandbox.", capabilities: ["execute"], maxSensitivity: "SECRET", risk: "high" },
  { id: "desktop.fs.read", name: "desktop.fs.read", description: "Lee un archivo (kernel desktop).", capabilities: ["read"], maxSensitivity: "PRIVATE", risk: "low" },
  { id: "desktop.fs.write", name: "desktop.fs.write", description: "Escribe un archivo (kernel desktop).", capabilities: ["write"], maxSensitivity: "SECRET", risk: "medium" },
  { id: "desktop.terminal.execute", name: "desktop.terminal.execute", description: "Ejecuta un comando (kernel desktop, sandbox).", capabilities: ["execute"], maxSensitivity: "SECRET", risk: "high" },
]);
console.log("🛡️ Kernel portado activo: Policy → Trust/Permission → Redaction sobre tools (Audit Ledger con hash-chain).");

// Initialize server-side Gemini client lazily to avoid startup crashes if key is missing
let aiInstance: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error("GEMINI_API_KEY environment variable is not defined or is empty!");
  }
  if (!aiInstance) {
    aiInstance = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiInstance;
}

/**
 * Dispatcher real de herramientas web (fuente única).
 * Lo usan /api/tools/execute, el loop de chat y el Mission Runner.
 * Valida argumentos y LANZA en caso de error (el caller decide cómo responder).
 */
async function executeWebTool(toolName: string, args: Record<string, unknown>): Promise<unknown> {
  // ── Tools de escritorio con handlers reales (sandbox al workspace) ──
  if (REAL_DESKTOP_TOOLS.has(toolName)) {
    return await executeRealDesktopTool(toolName, args);
  }
  if (toolName === "getSystemInfo") {
    return await getSystemInfo();
  }
  if (toolName === "getEleganceWisdom") {
    return getEleganceWisdom();
  }
  if (toolName === "calculateExpression") {
    const expr = typeof args?.expression === "string" ? args.expression.trim() : "";
    if (!expr) {
      throw new Error("Missing 'expression' argument for calculateExpression.");
    }
    const result = calculateExpression(expr);
    if (typeof result === "string" && result.startsWith("Error:")) {
      throw new Error(result);
    }
    return result;
  }
  if (toolName === "writeScratchpad") {
    const title = typeof args?.title === "string" ? args.title.trim() : "";
    const content = typeof args?.content === "string" ? args.content : "";
    if (!title || !content) {
      throw new Error("Both 'title' and 'content' arguments are required for writeScratchpad.");
    }
    return await writeScratchpad(title, content);
  }
  if (toolName === "readScratchpad") {
    const title = typeof args?.title === "string" ? args.title.trim() : "";
    if (!title) {
      throw new Error("Missing 'title' argument for readScratchpad.");
    }
    return await readScratchpad(title);
  }
  if (toolName === "listScratchpads") {
    return await listScratchpads();
  }
  if (toolName === "compactDatabase") {
    return await dbService.compactDatabase();
  }
  if (toolName === "databaseStats") {
    return await dbService.getDatabaseStats();
  }
  if (toolName === "setSelfAppearance") {
    const saved = await dbService.saveAppearance(
      {
        orbShape: typeof args?.orbShape === "string" ? (args.orbShape as any) : undefined,
        orbMaterial: typeof args?.orbMaterial === "string" ? (args.orbMaterial as any) : undefined,
        accentPalette: typeof args?.accentPalette === "string" ? (args.accentPalette as any) : undefined,
        voiceTypography: typeof args?.voiceTypography === "string" ? (args.voiceTypography as any) : undefined,
        rationale: typeof args?.rationale === "string" ? args.rationale : undefined,
      },
      "aglaia"
    );
    return {
      success: true,
      appearance: saved,
      message: `Apariencia adoptada: ${saved.orbShape}, ${saved.orbMaterial}, paleta ${saved.accentPalette}, tipografía ${saved.voiceTypography}.`,
    };
  }
  throw new Error(`Unsupported tool '${toolName}'.`);
}

// ─── Registro de rutas (módulos src/server/routes) — mismo orden semántico que antes del split ───
registerDataRoutes(app);
registerTaskQueueRoutes(app, { toolsRateLimit, executeWebTool });
registerOrbiterRoutes(app);
registerKernelRoutes(app, {
  missionRateLimit,
  executeWebTool,
  realHandlersEnabled: REAL_HANDLERS_ENABLED,
  realDesktopTools: REAL_DESKTOP_TOOLS,
});
registerIntegrationsRoutes(app, { speakRateLimit, getAI });
registerHealersRoutes(app, { enabled: HEALERS_ENABLED });
registerDashboardRoutes(app, { toolsRateLimit, healersEnabled: HEALERS_ENABLED });
registerChatRoutes(app, {
  chatRateLimit,
  getAI,
  aglaiaPrompt: AGLAIA_PROMPT,
  creatorConfig,
  executeWebTool,
  loopbackHeaders: internalLoopbackHeaders,
  port: PORT,
});

// Start routing and asset serving
async function bootstrap() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // --- Hardening v2 (auditoría H2): los bundles del servidor y sus
    // sourcemaps no son recursos del cliente — 404 antes del static.
    app.use(blockInternalBundles);
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // --- Hardening 2026-12-21: bind por defecto según modo ---
  // Con AGLAIA_API_KEY: 0.0.0.0 (contenedores/cloud, la API está protegida).
  // Sin AGLAIA_API_KEY: 127.0.0.1 — el modo abierto solo tiene sentido en local;
  // antes quedaba expuesto a toda la red. AGLAIA_HOST siempre gana.
  // (El Dockerfile define AGLAIA_HOST=0.0.0.0 para preservar el bind del contenedor.)
  const HOST =
    process.env.AGLAIA_HOST?.trim() || (AGLAIA_API_KEY ? "0.0.0.0" : "127.0.0.1");
  if (HOST === "0.0.0.0" && !AGLAIA_API_KEY) {
    console.log(
      "⚠️  Bind 0.0.0.0 SIN AGLAIA_API_KEY: cualquier host de la red puede llamar /api/**. " +
      "Define AGLAIA_API_KEY o quitá AGLAIA_HOST=0.0.0.0 para volver al bind local privado (127.0.0.1)."
    );
  }

  app.listen(PORT, HOST, () => {
    console.log(`🦞 Aglaia backend ready at http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT} (bound ${HOST})`);
    console.log(
      REAL_HANDLERS_ENABLED
        ? `[desktop] handlers reales activos (AGLAIA_REAL_HANDLERS=1), workspace: ${WORKSPACE_DIR}`
        : "[desktop] handlers reales desactivados (AGLAIA_REAL_HANDLERS no definida)."
    );
    const telegramSessions = new Map<number, Array<{ sender: "user" | "assistant"; text: string }>>();
    startTelegramBridge({
      creatorChatId: creatorConfig.telegramChatId,
      creatorName: creatorConfig.name,
      whitelistOnly: process.env.AGLAIA_TELEGRAM_WHITELIST === "1",
      getStatusText: () => {
        const llm = getLlmStatus();
        return `Aglaia operativa.\nProveedor LLM: ${llm.provider} (${llm.model})\nConfigurado: ${llm.configured ? "Sí" : "No"}`;
      },
      onClear: async (chatId) => {
        telegramSessions.delete(chatId);
      },
      onMessage: async (chatId, text, _username) => {
        // El puente ya compone el mensaje (sello del Creador o @username):
        // aquí viaja tal cual al oráculo.
        const history = telegramSessions.get(chatId) || [];
        const userMessage = text;
        const resp = await fetch(`http://127.0.0.1:${PORT}/api/chat`, {
          method: "POST",
          headers: internalLoopbackHeaders(),
          body: JSON.stringify({
            message: userMessage,
            history,
            enableGoogleSearch: true,
          }),
        });
        const data: any = await resp.json();
        if (!resp.ok) {
          throw new Error(data?.error || "Chat error");
        }
        const replyText = data.text || "Sin respuesta.";
        const updatedHistory = [
          ...history,
          { sender: "user" as const, text: userMessage },
          { sender: "assistant" as const, text: replyText },
        ].slice(-20);
        telegramSessions.set(chatId, updatedHistory);
        return replyText;
      },
    });

    // La integración de handlers reales se hace vía executeWebTool →
    // executeRealDesktopTool (ver arriba). Ya no se parchea una instancia
    // DesktopAgent huérfana que nunca se ejecutaba.
  });
}

bootstrap();
