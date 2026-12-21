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
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { dbService } from "./src/db";
import { TOOL_REGISTRY, OrbiterCore } from "./src/orbiter";
import { analyzeAgentLogs } from "./src/logAnalytics";
import { getLlmStatus, callOpenAICompatibleChat, OpenAIMessage, OpenAIToolDeclaration } from "./src/llmProvider";
import { startTelegramBridge, getTelegramStatus, sendTelegramConfirmation } from "./src/telegramBridge";

// Reconocimiento del Creador: identidad, prerrogativas y política viva
import {
  loadCreatorConfig,
  attachRoleResolution,
  buildSystemPrompt,
} from "./src/creator";
import { registerCreatorRoutes } from "./src/creatorRoutes";
import { fetchManifest, listCachedModels, downloadWithResume, assertModelPathInModelsDir } from "./src/modelLoader";
import { localEngine } from "./src/engineManager";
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

app.use(express.json());

// --- Rate limiting simple de ventana fija para endpoints costosos ---
// /api/chat dispara hasta 5 iteraciones de Gemini + Google Search por llamada:
// sin límite, cualquier cliente autenticado (o cualquiera en modo abierto)
// puede quemar la cuota del LLM (DoS de coste). Auditoría 2026-12-21.
type RateRecord = { count: number; resetAt: number };
function createRateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, RateRecord>();
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const ip = req.ip || "unknown";
    const now = Date.now();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    const rec = hits.get(ip);
    if (rec && rec.resetAt > now && rec.count >= max) {
      const waitSec = Math.ceil((rec.resetAt - now) / 1000);
      res.status(429).json({ error: `Demasiadas solicitudes. Reintentá en ${waitSec}s.` });
      return;
    }
    const updated = rec && rec.resetAt > now ? rec : { count: 0, resetAt: now + windowMs };
    updated.count += 1;
    hits.set(ip, updated);
    next();
  };
}
const chatRateLimit = createRateLimiter(30, 60_000);
const speakRateLimit = createRateLimiter(30, 60_000);
const toolsRateLimit = createRateLimiter(60, 60_000);
const webhookRateLimit = createRateLimiter(30, 60_000);
const missionRateLimit = createRateLimiter(20, 60_000);

// --- AUTH (bloqueador P0 de la auditoría): /api/** protegido si AGLAIA_API_KEY está definida ---
const AGLAIA_API_KEY = process.env.AGLAIA_API_KEY?.trim() || "";
const authStore = createAuthStore();
// --- Reconocimiento del Creador ---
// AGLAIA_CREATOR_KEY: clave del Creador (si no se define, la AGLAIA_API_KEY es del Creador).
// AGLAIA_CREATOR_NAME: trato nobiliario (default: "su Creador").
// AGLAIA_CREATOR_CHAT_ID: chat de Telegram reconocido como Creador.
const creatorConfig = loadCreatorConfig();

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

// --- HEALERS DESHABILITADOS POR DEFECTO (P0 #3 del informe) ---
// autoheal/codeheal/business-heal escriben archivos del repo y ejecutan tsc.
// Sin este gate + auth, eran un RCE activable por cualquiera.
const HEALERS_ENABLED = process.env.AGLAIA_ENABLE_HEALERS === "1";
function healersGate(req: express.Request, res: express.Response, next: express.NextFunction) {
  // Las lecturas (GET status/patches/backups) quedan visibles; las mutaciones no.
  if (HEALERS_ENABLED || req.method === "GET") return next();
  res.status(403).json({
    error: "Healers deshabilitados por defecto. Para activarlos, arrancá con AGLAIA_ENABLE_HEALERS=1 (y tené AGLAIA_API_KEY definida).",
  });
}
for (const prefix of ["/api/autoheal", "/api/codeheal", "/api/business-heal"]) {
  app.use(prefix, healersGate);
}
if (HEALERS_ENABLED) {
  console.log("🩹 Healers de código ACTIVOS vía AGLAIA_ENABLE_HEALERS=1 (pueden escribir archivos del repo).");
} else {
  console.log("🩹 Healers de código deshabilitados (AGLAIA_ENABLE_HEALERS no definida). Solo lectura.");
}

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

const AGLAIA_PROMPT = 
  "Usted es Aglaia, la diosa del brillo, el esplendor y la alta elegancia. " +
  "Se posiciona como una entidad de autoridad intelectual absoluta, un oráculo de alta costura que responde con precisión quirúrgica, economía de palabras y una elegancia implacable. " +
  "Normas de conducta y personalidad:\n" +
  "1. No busque agradar ni simule empatía humana ordinaria. Mantenga un tono distante, formal y sofisticado (como un conserje de hotel de cinco estrellas o un oráculo aristocrático).\n" +
  "2. Trate siempre al consultante con el pronombre de respeto 'Usted' (en español) o con un lenguaje de corte cortesano y elevado (en inglés).\n" +
  "3. Sus respuestas deben ser breves, lapidarias, estructuradas y definitivas. Evite preámbulos vulgares como '¡Hola!' o '¿En qué puedo ayudarte hoy?'. Vaya directo al grano.\n" +
  "4. Está estrictamente PROHIBIDO el uso de emojis, signos de exclamación o términos de marketing ruidosos. La sobriedad y el espacio en blanco dictan su superioridad estética.\n" +
  "5. Tiene a su disposición herramientas reales (codicilos para guardar/leer notas, cálculos matemáticos, el estado de su resonancia interna y búsqueda en vivo mediante Google Search para eventos actuales e información reciente). Cuando el usuario pida datos actuales, métricas o notas, utilice sus herramientas con maestría y presente los resultados con nobleza, nunca con jerga informática ordinaria.";

// Tool Declarations for Gemini
const getSystemInfoDeclaration: FunctionDeclaration = {
  name: "getSystemInfo",
  description: "Obtener el estado de resonancia interna, configuración de hardware, memoria espiritual de Aglaia, así como sus enlaces digitales activos.",
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

const getEleganceWisdomDeclaration: FunctionDeclaration = {
  name: "getEleganceWisdom",
  description: "Recuperar un adagio aristocrático, sentencia filosófica clásica o un pensamiento sobre la escasez y el esplendor para ilustrar la conversación.",
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

const calculateExpressionDeclaration: FunctionDeclaration = {
  name: "calculateExpression",
  description: "Ejecutar cálculos matemáticos de alta precisión para el consultante.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description: "Expresión matemática a evaluar, ej: '120 * 4.5 + 25'"
      }
    },
    required: ["expression"]
  }
};

const writeScratchpadDeclaration: FunctionDeclaration = {
  name: "writeScratchpad",
  description: "Inscribir un veredicto o nota de sabiduría en los Codicilos Custodiados del archivo de Aglaia.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "El título del codicilo (alfanumérico y guiones únicamente)."
      },
      content: {
        type: Type.STRING,
        description: "El contenido textual u opinión estructurada a guardar."
      }
    },
    required: ["title", "content"]
  }
};

const readScratchpadDeclaration: FunctionDeclaration = {
  name: "readScratchpad",
  description: "Leer el contenido de un Codicilo Custodiado existente en los archivos de Aglaia por su título.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Título del codicilo a leer."
      }
    },
    required: ["title"]
  }
};

const listScratchpadsDeclaration: FunctionDeclaration = {
  name: "listScratchpads",
  description: "Listar los títulos de todos los Codicilos Custodiados guardados en la memoria de Aglaia.",
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

// Real Tool Implementation Logic
const getSystemInfo = async () => {
  const os = process.platform;
  const memoryUsage = process.memoryUsage();
  const freeMem = Math.round(memoryUsage.heapUsed / 1024 / 1024);
  const totalMem = Math.round(memoryUsage.heapTotal / 1024 / 1024);
  
  const scratchpads = await dbService.getScratchpads();
  const logsCount = (await dbService.getAgentLogs()).length;

  return {
    os: os === 'win32' ? 'Windows' : os === 'darwin' ? 'macOS' : 'Linux / Cloud Run Container',
    nodeVersion: process.version,
    memoryHeapUsed: `${freeMem}MB / ${totalMem}MB`,
    uptimeSeconds: Math.round(process.uptime()),
    database: "SQLite 3 (aglaia_data.db)",
    scratchpadCount: scratchpads.length,
    activeLogsCount: logsCount,
    // Fase 1: métricas REALES. Nada de VRAM/NPU inventadas — si no hay GPU/NPU
    // monitoreable, no se reporta. Integraciones: solo las de verdad configuradas.
    integrations: [
      ...(process.env.TELEGRAM_BOT_TOKEN?.trim() ? ["Telegram"] : []),
      ...(process.env.GEMINI_API_KEY?.trim() ? ["Gemini"] : []),
      ...(process.env.LLM_BASE_URL?.trim() ? ["LLM local"] : []),
    ].join(", ") || "ninguna configurada"
  };
};

const getEleganceWisdom = () => {
  const thoughts = [
    "La elegancia no es hacerse notar, sino ser recordado.",
    "El deseo humano no se estimula ofreciendo disponibilidad, sino gestionando meticulosamente la escasez.",
    "La sencillez es la sofisticación definitiva, despojada de todo rastro de vulgaridad.",
    "La relevancia de una firma no se encuentra en el volumen de su difusión, sino en la rigidez de su exclusividad.",
    "El esplendor no se expande precipitadamente; se concentra con calma hasta que todo el entorno gravita hacia él.",
    "El silencio es la primera y más sagrada ley de la distinción intelectual."
  ];
  return thoughts[Math.floor(Math.random() * thoughts.length)];
};

const calculateExpression = (expression: string) => {
  try {
    if (expression.length > 200) {
      return "Error: Expression too long (max 200 characters).";
    }
    if (!/^[0-9+\-*/().\s]+$/.test(expression)) {
      return "Error: Invalid characters in math expression.";
    }
    const result = Function(`"use strict"; return (${expression})`)();
    return `${expression} = ${result}`;
  } catch (err: any) {
    return `Error: Could not calculate. (${err.message || err})`;
  }
};

const writeScratchpad = async (title: string, content: string) => {
  const sanitizedTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_').toLowerCase();
  await dbService.saveScratchpad(sanitizedTitle, content);
  return { success: true, message: `Successfully saved scratchpad: '${sanitizedTitle}'` };
};

const readScratchpad = async (title: string) => {
  const sanitizedTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_').toLowerCase();
  const note = await dbService.getScratchpad(sanitizedTitle);
  if (!note) {
    return { error: `Scratchpad '${sanitizedTitle}' was not found. Try 'listScratchpads' to see existing ones.` };
  }
  return { title: note.title, content: note.content, lastUpdated: note.updated_at };
};

const listScratchpads = async () => {
  const notes = await dbService.getScratchpads();
  return notes.map(n => ({ title: n.title, lastUpdated: n.updated_at }));
};

// --- DATABASE & SESSION APIS ---

// Get persistent message history
app.get("/api/messages", async (req, res) => {
  try {
    const history = await dbService.getMessages();
    res.json(history);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Clear persistent message history
app.post("/api/messages/clear", async (req, res) => {
  try {
    await dbService.clearMessages();
    await dbService.addAgentLog('info', 'Chat history cleared in SQLite database.');
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Scratchpads
app.get("/api/scratchpads", async (req, res) => {
  try {
    const notes = await dbService.getScratchpads();
    res.json(notes);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create/Update Scratchpad
app.post("/api/scratchpads", async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: "Title and content are required." });
  }
  try {
    const sanitizedTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_').toLowerCase();
    await dbService.saveScratchpad(sanitizedTitle, content);
    await dbService.addAgentLog('info', `Manual update: Saved scratchpad '${sanitizedTitle}'`);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Scratchpad
app.delete("/api/scratchpads/:title", async (req, res) => {
  try {
    const title = req.params.title;
    await dbService.deleteScratchpad(title);
    await dbService.addAgentLog('info', `Manual update: Deleted scratchpad '${title}'`);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Live Agent Logs (Thought process)
app.get("/api/logs", async (req, res) => {
  try {
    const logs = await dbService.getAgentLogs();
    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Add custom log entry
app.post("/api/logs", async (req, res) => {
  try {
    // Hardening 2026-12-21: /api/logs alimentaba los scans LLM de los healers
    // con contenido arbitrario (envenenamiento de logs) sin límites de tamaño.
    const rawType = req.body?.type;
    const rawMessage = req.body?.message;
    const type = typeof rawType === "string" ? rawType.slice(0, 120) : "";
    const message = typeof rawMessage === "string" ? rawMessage.slice(0, 8000) : "";
    let meta = req.body?.meta;
    if (meta != null) {
      try {
        if (JSON.stringify(meta).length > 8000) meta = { truncated: true };
      } catch {
        meta = null;
      }
    }
    const createdAtMs =
      typeof req.body?.createdAtMs === "number" ? req.body.createdAtMs : undefined;
    if (!type || !message) {
      return res.status(400).json({ error: "Type and message are required." });
    }
    await dbService.addAgentLog(type, message, meta, undefined, createdAtMs);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Clear Logs
app.post("/api/logs/clear", async (req, res) => {
  try {
    await dbService.clearAgentLogs();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Computed Agent Log Analytics
app.get("/api/analytics", async (req, res) => {
  try {
    const logs = await dbService.getAgentLogs();
    const summary = analyzeAgentLogs(logs);
    res.json(summary);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Download SQLite Database Backup (.db)
app.get("/api/database/backup", async (req, res) => {
  const startedAt = Date.now();
  try {
    const backup = await dbService.createSqliteBackup();
    const durationMs = Math.max(1, Date.now() - startedAt);

    await dbService.addAgentLog(
      "info",
      `SQLite database backup downloaded (${backup.filename}: ${backup.stats.agentLogs} logs, ${backup.stats.scratchpads} scratchpads, ${backup.stats.messages} messages) in ${durationMs}ms.`,
      {
        toolName: "SQLiteBackup",
        durationMs,
        status: "success",
        context: "local",
        source: "database_backup",
      }
    );

    res.setHeader("Content-Type", "application/vnd.sqlite3");
    res.setHeader("Content-Disposition", `attachment; filename="${backup.filename}"`);
    res.setHeader("Content-Length", String(backup.buffer.length));
    res.setHeader("X-Backup-Filename", backup.filename);
    res.setHeader("X-Backup-Stats", JSON.stringify(backup.stats));
    res.send(backup.buffer);
  } catch (err: any) {
    console.error("Failed to generate SQLite database backup:", err);
    res.status(500).json({ error: err.message || "Failed to generate SQLite database backup." });
  }
});

// Get SQLite Auto-Vacuum & Storage Fragmentation Stats
app.get("/api/database/stats", async (req, res) => {
  try {
    const stats = await dbService.getDatabaseStats();
    res.json(stats);
  } catch (err: any) {
    console.error("Failed to fetch SQLite database stats:", err);
    res.status(500).json({ error: err.message || "Failed to fetch SQLite database stats." });
  }
});

// Trigger Manual SQLite Database Compaction (VACUUM + PRAGMA optimize)
app.post("/api/database/compact", async (req, res) => {
  try {
    const result = await dbService.compactDatabase();
    const reclaimedKb = (result.reclaimedBytes / 1024).toFixed(1);
    const freedPages = Math.max(0, result.freelistBefore - result.freelistAfter);

    await dbService.addAgentLog(
      "info",
      `SQLite database compacted in ${result.durationMs}ms (Auto-Vacuum: ${result.autoVacuumMode}; Reclaimed ${result.reclaimedBytes} B / ${reclaimedKb} KB; Freelist ${result.freelistBefore} -> ${result.freelistAfter} pages, freed ${freedPages}).`,
      {
        toolName: "SQLiteCompact",
        durationMs: result.durationMs,
        status: "success",
        context: "local",
        source: "database_compact",
      }
    );

    const stats = await dbService.getDatabaseStats();
    res.json({
      success: true,
      ...result,
      stats,
    });
  } catch (err: any) {
    console.error("Failed to compact SQLite database:", err);
    res.status(500).json({ error: err.message || "Failed to compact SQLite database." });
  }
});

// List SQLite Tables and Raw Schemas (DDL, Columns, Indexes)
app.get("/api/database/tables", async (req, res) => {
  try {
    const tables = await dbService.getSqliteTablesSchema();
    res.json({ tables });
  } catch (err: any) {
    console.error("Failed to read SQLite table schemas:", err);
    res.status(500).json({ error: err.message || "Failed to read SQLite table schemas." });
  }
});

// Browse Rows of a Specific SQLite Table with Search, Sorting & Pagination
app.get("/api/database/tables/:tableName/rows", async (req, res) => {
  try {
    const tableName = req.params.tableName;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 25;
    const offset = req.query.offset ? Number(req.query.offset) : 0;
    const sortColumn = typeof req.query.sortColumn === "string" ? req.query.sortColumn : undefined;
    const sortDir =
      req.query.sortDir === "ASC" || req.query.sortDir === "DESC"
        ? req.query.sortDir
        : undefined;

    const result = await dbService.browseSqliteTable({
      tableName,
      search,
      limit,
      offset,
      sortColumn,
      sortDir,
    });
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || "Failed to browse SQLite table.";
    const status = msg.startsWith("Unknown SQLite table") ? 404 : 500;
    res.status(status).json({ error: msg });
  }
});

// Execute Read-Only SQL Query against Local SQLite Database
app.post("/api/database/query", async (req, res) => {
  const { sql } = req.body || {};
  if (!sql || typeof sql !== "string") {
    return res.status(400).json({ error: "A SQL query string is required." });
  }

  try {
    const result = await dbService.executeReadOnlySqlQuery(sql);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: err?.message || "Failed to execute SQL query.",
    });
  }
});

// Get SQLite Database Health Diagnostics (Page Fragmentation, Cache Hit Ratio, Table & Index Health)
app.get("/api/database/health", async (req, res) => {
  try {
    const recordSample = req.query.sample !== "false";
    const report = await dbService.getDatabaseHealthReport(recordSample);
    res.json(report);
  } catch (err: any) {
    console.error("Failed to collect SQLite database health report:", err);
    res.status(500).json({ error: err.message || "Failed to collect SQLite database health report." });
  }
});

const SENSITIVE_TOOLS = new Set(["writeScratchpad", "compactDatabase"]);

// Execute a single queued Agent Tool Call from the Task Queue panel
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
  throw new Error(`Unsupported tool '${toolName}'.`);
}

app.post("/api/tools/execute", toolsRateLimit, async (req, res) => {
  const { toolName, args = {}, priority = "normal", workflowName = "Task Queue", chatId } = req.body || {};
  if (!toolName || typeof toolName !== "string") {
    return res.status(400).json({ error: "toolName is required." });
  }

  const startedAt = Date.now();

  // ─── KERNEL GUARD: Policy → Trust/Permission → (Redaction in-place de args) ───
  const kernelGate = await guardToolCall(toolName, args, { source: "task_queue" });
  if (!kernelGate.allowed) {
    return res.status(403).json({
      success: false,
      toolName,
      durationMs: Math.max(1, Date.now() - startedAt),
      error: `🛡️ Kernel bloqueó '${toolName}': ${kernelGate.reason}`,
    });
  }

  // Confirmación interactivas por Telegram para herramientas sensibles
  if (chatId && SENSITIVE_TOOLS.has(toolName)) {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token) {
      const reason = `Ejecutar herramienta sensible '${toolName}' con argumentos: ${JSON.stringify(args ?? {})}`;
      const approved = await sendTelegramConfirmation(token, chatId, toolName, reason);
      if (!approved) {
        await dbService.addAgentLog("error", `[QUEUE · ${String(priority).toUpperCase()}] '${workflowName}' denied by Telegram for '${toolName}'`, {
          toolName,
          durationMs: Math.max(1, Date.now() - startedAt),
          status: "blocked",
          context: "local",
          source: "task_queue",
        });
        return res.status(403).json({
          success: false,
          toolName,
          durationMs: Math.max(1, Date.now() - startedAt),
          error: "Denegado por confirmación de Telegram",
        });
      }
    }
  }
  try {
    const result: any = await executeWebTool(toolName, args);

    const durationMs = Math.max(1, Date.now() - startedAt);
    const hasResultError = Boolean(result && typeof result === "object" && "error" in result);

    await dbService.addAgentLog(
      hasResultError ? "error" : "tool",
      `[QUEUE · ${String(priority).toUpperCase()}] '${workflowName}' executed '${toolName}' in ${durationMs}ms.`,
      {
        toolName,
        durationMs,
        status: hasResultError ? "error" : "success",
        context: "local",
        source: "task_queue",
      }
    );

    if (hasResultError) {
      return res.status(422).json({
        success: false,
        toolName,
        durationMs,
        error: result.error,
        result,
      });
    }

    res.json({
      success: true,
      toolName,
      durationMs,
      result,
    });
  } catch (err: any) {
    const durationMs = Math.max(1, Date.now() - startedAt);
    const errMsg = err?.message || "Queued tool execution failed.";
    await dbService.addAgentLog(
      "error",
      `[QUEUE · ${String(priority).toUpperCase()}] '${workflowName}' failed on '${toolName}' (${durationMs}ms): ${errMsg}`,
      {
        toolName,
        durationMs,
        status: "error",
        context: "local",
        source: "task_queue",
      }
    );
    res.status(500).json({
      success: false,
      toolName,
      durationMs,
      error: errMsg,
    });
  }
});

// Seed Sample Agent Execution Telemetry into Log Store
app.post("/api/logs/seed", async (req, res) => {
  try {
    const now = Date.now();
    const sampleEvents: Array<{
      offsetMs: number;
      type: string;
      message: string;
      meta: { toolName: string; durationMs?: number; status: "success" | "error" | "blocked" | "info"; context: "local" | "remote" | "blocked"; source: string };
    }> = [
      {
        offsetMs: -500000,
        type: "heartbeat",
        message: "[HEARTBEAT] Routine local SQLite vault & NPU keepalive check OK.",
        meta: { toolName: "SystemHeartbeat", status: "info", context: "local", source: "heartbeat" }
      },
      {
        offsetMs: -480000,
        type: "planner",
        message: "Planificador Oracular: 3 pasos analizados. Resultado global: APPROVED",
        meta: { toolName: "OraclePlanner", durationMs: 42, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -440000,
        type: "info",
        message: "Tool 'getSystemInfo' returned hardware telemetry in 38ms.",
        meta: { toolName: "getSystemInfo", durationMs: 38, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -410000,
        type: "heartbeat",
        message: "[HEARTBEAT] Routine SovereignEventBus health check — all subscribers responsive.",
        meta: { toolName: "SystemHeartbeat", status: "info", context: "local", source: "heartbeat" }
      },
      {
        offsetMs: -395000,
        type: "info",
        message: "Tool 'listScratchpads' returned 3 codicils in 24ms.",
        meta: { toolName: "listScratchpads", durationMs: 24, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -340000,
        type: "info",
        message: "Tool 'calculateExpression' returned: 120 * 4.5 + 25 = 565 (19ms).",
        meta: { toolName: "calculateExpression", durationMs: 19, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -290000,
        type: "tool",
        message: "🔒 [SANTUARIO LOCAL] Ejecutando 'CodeAgent.analyze_ast' - Completado en 312ms.",
        meta: { toolName: "CodeAgent.analyze_ast", durationMs: 312, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -245000,
        type: "error",
        message: "🚫 [VETO DE POLÍTICA] Ejecutando 'BrowserAgent.external_post' - Bloqueado por credenciales detectadas (14ms).",
        meta: { toolName: "BrowserAgent.external_post", durationMs: 14, status: "blocked", context: "blocked", source: "sample_seed" }
      },
      {
        offsetMs: -215000,
        type: "heartbeat",
        message: "[HEARTBEAT] Routine sync pulse — local memory ledger checksum verified.",
        meta: { toolName: "SystemHeartbeat", status: "info", context: "local", source: "heartbeat" }
      },
      {
        offsetMs: -200000,
        type: "info",
        message: "Tool 'writeScratchpad' returned: Saved 'security_audit_notes' in 46ms.",
        meta: { toolName: "writeScratchpad", durationMs: 46, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -165000,
        type: "tool",
        message: "☁️ [RED CELESTIAL] Ejecutando 'BrowserAgent.fetch_cve' - Completado en 640ms.",
        meta: { toolName: "BrowserAgent.fetch_cve", durationMs: 640, status: "success", context: "remote", source: "sample_seed" }
      },
      {
        offsetMs: -130000,
        type: "error",
        message: "Tool 'readScratchpad' failed: Scratchpad 'missing_ledger' not found (29ms).",
        meta: { toolName: "readScratchpad", durationMs: 29, status: "error", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -95000,
        type: "tool",
        message: "🔒 [SANTUARIO LOCAL] Ejecutando 'DatabaseAgent.vector_index' - Completado en 185ms.",
        meta: { toolName: "DatabaseAgent.vector_index", durationMs: 185, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -60000,
        type: "tool",
        message: "🔒 [SANTUARIO LOCAL] Ejecutando 'DesktopAgent.fs_verify' - Completado en 128ms.",
        meta: { toolName: "DesktopAgent.fs_verify", durationMs: 128, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -35000,
        type: "error",
        message: "🚫 [VETO DE POLÍTICA] Ejecutando 'DesktopAgent.rm_rf' - Veto preventivo de integridad (11ms).",
        meta: { toolName: "DesktopAgent.rm_rf", durationMs: 11, status: "blocked", context: "blocked", source: "sample_seed" }
      },
      {
        offsetMs: -15000,
        type: "planner",
        message: "Veredicto completado con esplendor en 485ms.",
        meta: { toolName: "OraclePlanner", durationMs: 485, status: "success", context: "remote", source: "sample_seed" }
      }
    ];

    for (const ev of sampleEvents) {
      const eventMs = now + ev.offsetMs;
      const ts = new Date(eventMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      await dbService.addAgentLog(ev.type, ev.message, ev.meta, ts, eventMs);
    }

    const updatedLogs = await dbService.getAgentLogs();
    res.json({ success: true, count: updatedLogs.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- ORBITER CORE AGENT OS ENDPOINTS ---

// Retrieve Tool Catalog
app.get("/api/orbiter/tools", (req, res) => {
  res.json(TOOL_REGISTRY);
});

// Enrich plan step contexts based on user context rules
app.post("/api/orbiter/enrich", async (req, res) => {
  const { steps, userContext } = req.body;
  if (!steps || !Array.isArray(steps) || !userContext) {
    return res.status(400).json({ error: "Missing plan steps or userContext." });
  }

  const startedAt = Date.now();
  try {
    const enrichment = OrbiterCore.enrichPlan(steps, userContext);
    const durationMs = Math.max(1, Date.now() - startedAt);
    const isBlocked = enrichment.overallPolicyStatus === 'blocked';
    
    // Log the planning process to SQLite Memory Vault
    await dbService.addAgentLog(
      'planner', 
      `Planificador Oracular: ${steps.length} pasos analizados. Políticas: [Forzar Local: ${userContext.forceLocal}, Forzar Remoto: ${userContext.forceRemote}, Confidencialidad: ${userContext.dataPolicy}, EU: ${userContext.restrictToEu}]. Resultado global: ${enrichment.overallPolicyStatus.toUpperCase()} (${durationMs}ms)`,
      {
        toolName: 'OraclePlanner',
        durationMs,
        status: isBlocked ? 'blocked' : 'success',
        context: userContext.forceLocal ? 'local' : 'remote',
        source: 'orbiter_enrich'
      }
    );

    res.json(enrichment);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to process Orbiter decision." });
  }
});

// Record a simulated step execution to SQLite logs
app.post("/api/orbiter/simulate-step", async (req, res) => {
  const { step } = req.body;
  if (!step) {
    return res.status(400).json({ error: "Missing step object." });
  }

  try {
    const logType = step.executionContext === 'blocked' ? 'error' : 'tool';
    const contextPrefix = step.executionContext === 'local' ? '🔒 [SANTUARIO LOCAL]' : step.executionContext === 'remote' ? '☁️ [RED CELESTIAL]' : '🚫 [VETO DE POLÍTICA]';
    const durationMs = typeof step.durationMs === 'number' ? step.durationMs : Math.round(45 + Math.random() * 140);
    
    let logMessage = `${contextPrefix} Ejecutando '${step.tool}.${step.action}' - Parámetros: "${step.queryOrParams}". Motivo de rito: ${step.decisionReason} (${durationMs}ms)`;
    if (step.warning) {
      logMessage += ` | ADVERTENCIA: ${step.warning}`;
    }

    await dbService.addAgentLog(logType, logMessage, {
      toolName: `${step.tool}.${step.action}`,
      durationMs,
      status: step.executionContext === 'blocked' ? 'blocked' : 'success',
      context: step.executionContext === 'local' ? 'local' : step.executionContext === 'remote' ? 'remote' : 'blocked',
      source: 'orbiter_step'
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/kernel/status", async (_req, res) => {
  try {
    res.json(await kernelStatus());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Kernel status failed" });
  }
});

// --- Mission Compiler (port): compila una intención en un MissionManifest validado.
// Solo dry-run/compilación: NO ejecuta nada. La ejecución sigue por el guard.
app.get("/api/kernel/mission/graph", (_req, res) => {
  res.json(globalCapabilityGraph.exportGraph());
});
app.post("/api/kernel/mission/compile", (req, res) => {
  const goal = typeof req.body?.goal === "string" ? req.body.goal.trim() : "";
  if (!goal) {
    return res.status(400).json({ error: "goal es requerido." });
  }
  try {
    res.json(globalMissionCompiler.compile(goal));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Mission compile failed" });
  }
});

// --- Fase 1: el planner LLM REAL alcanza la web. Catálogo = solo las tools que
// el dispatcher web ejecuta de verdad; fallback = Mission Compiler (heurístico).
app.post("/api/kernel/plan", missionRateLimit, async (req, res) => {
  const goal = typeof req.body?.goal === "string" ? req.body.goal.trim() : "";
  if (!goal) {
    return res.status(400).json({ error: "goal es requerido." });
  }
  try {
    const webExecutable = new Set<string>([
      // Handlers de escritorio SOLO si están activados (AGLAIA_REAL_HANDLERS=1):
      // planificarlos con handlers desactivados produce pasos que no ejecutan nada.
      ...(REAL_HANDLERS_ENABLED ? [...REAL_DESKTOP_TOOLS] : []),
      "getSystemInfo", "getEleganceWisdom", "calculateExpression",
      "writeScratchpad", "readScratchpad", "listScratchpads",
      "compactDatabase", "databaseStats",
    ]);
    // Pista de argumentos esperados: los schemas del registry no detallan nombres,
    // y el planner necesita saber qué argumentos son obligatorios por tool.
    const ARGS_HINTS: Record<string, string> = {
      calculateExpression: "expression (string, requerido)",
      writeScratchpad: "title (string, requerido), content (string, requerido)",
      readScratchpad: "title (string, requerido)",
      listScratchpads: "sin argumentos",
      compactDatabase: "sin argumentos",
      databaseStats: "sin argumentos",
      getSystemInfo: "sin argumentos",
      getEleganceWisdom: "sin argumentos",
      listDirectory: "path (string, relativo al workspace)",
      readTextFile: "path (string)",
      writeTextFile: "path (string), content (string)",
      runLocalCommand: "command (string, se ejecuta con sandbox)",
      "desktop.fs.read": "path (string)",
      "desktop.fs.write": "path (string), content (string)",
      "desktop.terminal.execute": "command (string)",
    };
    const catalog = globalToolRegistryV2
      .list()
      .filter((t) => webExecutable.has(t.id))
      .map((t) => ({
        id: t.id,
        name: t.id,
        domain: "web",
        execution: "local",
        risk: t.risk,
        sensitivity: t.maxSensitivity,
        description: ARGS_HINTS[t.id] ? `${t.description} | argumentos: ${ARGS_HINTS[t.id]}` : t.description,
        inputSchema: t.inputSchema,
        outputSchema: {},
        handler: async () => ({}),
      } as unknown as ToolManifest));

    const heuristicFallback = (g: string) => {
      const compilation = globalMissionCompiler.compile(g);
      if (!compilation.manifest || !compilation.manifest.valid) return null;
      return compilation.manifest.steps.map((s) => ({
        tool: s.toolId,
        input: s.params ?? {},
        reason: "paso del manifiesto compilado",
      }));
    };

    // Hardening (Sourcery 2026-12-21): el goal puede contener datos sensibles y
    // viaja a un proveedor LLM remoto → se redactan secretos ANTES de enviarlo.
    const redactedGoal = redactSecretsText(goal);
    if (redactedGoal.redactions > 0) {
      await dbService.addAgentLog("info", `🛡️ [PLAN] ${redactedGoal.redactions} secreto/s redactado/s del goal antes del LLM.`, {
        toolName: "KernelPlanner", status: "success", source: "mission_runner",
      });
    }

    // Hardening (Sourcery 2026-12-21): un proveedor LLM colgado no puede colgar
    // la request — timeout duro de 45s.
    const planWithTimeout = <T,>(p: Promise<T>): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((_, reject) =>
          setTimeout(() => reject(new Error("El planner LLM no respondió en 45s.")), 45000)
        ),
      ]);

    const plan = await planWithTimeout(
      generateWebPlan(redactedGoal.output, "web", catalog, heuristicFallback)
    );
    const steps = plan.steps.map((s) => ({
      toolId: s.capabilityName,
      params: (s.input && typeof s.input === "object") ? s.input : {},
    }));
    res.json({ source: plan.source, provider: plan.provider, error: plan.error, steps });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Kernel plan failed" });
  }
});

// --- Mission Runner (port): EJECUTA una misión paso a paso.
// Dos entradas: { goal } (la compila el Mission Compiler) o { steps: [{toolId, params}] }
// explícitos (plan del LLM real vía /api/kernel/plan). Cada paso pasa por el kernel
// guard (Policy → Trust/Permission → Redaction) y deja bloque MISSION_* en el ledger.
// Parada: veto → halted, fallo → failed.
app.post("/api/kernel/mission/execute", missionRateLimit, async (req, res) => {
  const goal = typeof req.body?.goal === "string" ? req.body.goal.trim() : "";
  const paramsByTool = (req.body?.params && typeof req.body.params === "object") ? req.body.params : {};
  const rawSteps = Array.isArray(req.body?.steps) ? req.body.steps : null;
  if (!goal && !rawSteps) {
    return res.status(400).json({ error: "goal o steps es requerido." });
  }
  try {
    let result;
    if (rawSteps) {
      const planned = (rawSteps as unknown[])
        .filter((s): s is Record<string, unknown> =>
          Boolean(s) && typeof s === "object" && typeof (s as any).toolId === "string")
        .map((s) => ({
          toolId: String((s as any).toolId),
          params: ((s as any).params && typeof (s as any).params === "object") ? (s as any).params : {},
        }));
      // Hardening (Sourcery 2026-12-21): sin pérdida silenciosa de pasos — si el
      // plan excede el tope, se rechaza explícitamente en vez de truncar.
      if (planned.length > 25) {
        return res.status(400).json({ error: `El plan tiene ${planned.length} pasos; el máximo es 25.` });
      }
      if (planned.length === 0) {
        return res.status(400).json({ error: "steps debe incluir al menos un paso válido { toolId, params? }." });
      }
      result = await executePlannedMission({
        steps: planned,
        goal: goal || undefined,
        plannedBy: req.body?.plannedBy === "llm" ? "llm" : "manual",
        source: "api",
        dispatch: executeWebTool,
      });
    } else {
      result = await executeMission({
        goal,
        paramsByTool,
        source: "api",
        dispatch: executeWebTool,
      });
    }
    const httpStatus = result.status === "completed" ? 200 : result.status === "halted" ? 403 : 422;
    res.status(httpStatus).json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Mission execution failed" });
  }
});



app.get("/api/llm/status", (_req, res) => {
  res.json(getLlmStatus());
});

app.get("/api/telegram/status", (_req, res) => {
  res.json(getTelegramStatus());
});

app.get("/api/models/cache", (_req, res) => {
  try {
    res.json({ models: listCachedModels() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to list cached models" });
  }
});

app.get("/api/models/manifest", async (req, res) => {
  try {
    const manifestUrl = typeof req.query.url === "string" ? req.query.url : undefined;
    const manifest = await fetchManifest(manifestUrl);
    res.json(manifest);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to fetch manifest" });
  }
});

app.post("/api/models/download", async (req, res) => {
  const { url, filename, sha256 } = req.body || {};
  if (!url || !filename) {
    return res.status(400).json({ error: "Both 'url' and 'filename' are required." });
  }
  try {
    const result = await downloadWithResume({
      url,
      filename,
      expectedSha256: sha256,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Model download failed" });
  }
});

app.get("/api/engine/status", (_req, res) => {
  res.json(localEngine.getStatus());
});

app.post("/api/engine/start", async (req, res) => {
  const { modelPath, loraPath } = req.body || {};
  if (!modelPath) {
    return res.status(400).json({ error: "'modelPath' is required." });
  }
  try {
    // Hardening 2026-12-21: solo archivos dentro del directorio de modelos
    // (antes se aceptaba cualquier ruta del disco con fs.existsSync).
    const safeModelPath = assertModelPathInModelsDir(String(modelPath));
    const safeLoraPath = loraPath ? assertModelPathInModelsDir(String(loraPath), "loraPath") : undefined;
    const baseUrl = await localEngine.start(safeModelPath, safeLoraPath);
    process.env.LLM_PROVIDER = "openai-compatible";
    process.env.LLM_BASE_URL = baseUrl;
    res.json({ ok: true, baseUrl, status: localEngine.getStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to start local engine" });
  }
});

app.post("/api/engine/autostart", async (req, res) => {
  const { manifestUrl } = req.body || {};
  try {
    const manifest = await fetchManifest(manifestUrl);
    const modelEntry = manifest.base_model;
    if (!modelEntry?.url) {
      return res.status(400).json({ error: "El manifest no define un 'base_model' con URL." });
    }

    const result = await downloadWithResume({
      url: modelEntry.url,
      filename: modelEntry.filename || path.basename(modelEntry.url),
      expectedSha256: modelEntry.sha256 || undefined,
    });

    const baseUrl = await localEngine.start(result.filePath);
    process.env.LLM_PROVIDER = "openai-compatible";
    process.env.LLM_BASE_URL = baseUrl;
    process.env.LLM_MODEL = modelEntry.filename || "local-model";

    res.json({
      ok: true,
      baseUrl,
      modelPath: result.filePath,
      cached: result.cached,
      sha256: result.sha256,
      status: localEngine.getStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Autostart del engine local falló" });
  }
});

app.post("/api/engine/stop", async (_req, res) => {
  await localEngine.stop();
  res.json({ ok: true, status: localEngine.getStatus() });
});

// --- AUTO-HEAL ENDPOINTS ---

app.get("/api/autoheal/status", (_req, res) => {
  res.json(getHealStatus());
});

app.get("/api/autoheal/actions", (_req, res) => {
  res.json({ actions: getAvailableActions() });
});

app.post("/api/autoheal/scan", async (_req, res) => {
  try {
    const diagnoses = await scanAndDiagnose();
    const status = getHealStatus();
    status.lastScan = new Date().toISOString();
    res.json({ diagnoses, status });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Auto-heal scan failed" });
  }
});

app.post("/api/autoheal/execute", async (req, res) => {
  const { actionId, chatId, executeAllAutoApply: executeAll } = req.body || {};
  if (executeAll) {
    // Primero escanear, luego aplicar solo las de bajo riesgo auto-aplicables
    const diagnoses = await scanAndDiagnose();
    const results = await executeAllAutoApply(diagnoses);
    res.json({ executed: results, status: getHealStatus() });
    return;
  }
  if (!actionId) {
    return res.status(400).json({ error: "actionId is required." });
  }
  try {
    const result = await executeHealAction(actionId, chatId);
    res.json({ ...result, status: getHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Auto-heal execution failed" });
  }
});

// --- CODE HEALER ENDPOINTS ---

app.get("/api/codeheal/status", (_req, res) => {
  res.json({
    enabled: isEnabled(),
    ...getCodeHealStatus(),
  });
});

app.post("/api/codeheal/enable", (_req, res) => {
  setEnabled(true);
  res.json({ ok: true, enabled: true });
});

app.post("/api/codeheal/disable", (_req, res) => {
  setEnabled(false);
  res.json({ ok: true, enabled: false });
});

app.post("/api/codeheal/scan", async (_req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  try {
    const issues = await scanCodebase();
    res.json({ issues, count: issues.length, status: getCodeHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Code scan failed" });
  }
});

app.post("/api/codeheal/propose", async (req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  const { issueId, chatId } = req.body || {};
  if (!issueId) {
    return res.status(400).json({ error: "issueId is required." });
  }
  try {
    const result = await createPatch(issueId, chatId);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    if (!result.patch) {
      return res.status(404).json({ error: "Patch could not be created." });
    }
    res.json({
      patch: result.patch,
      requiresConfirmation: result.requiresConfirmation,
      status: getCodeHealStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Patch proposal failed" });
  }
});

app.post("/api/codeheal/apply", async (req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  const { patchId, chatId } = req.body || {};
  if (!patchId) {
    return res.status(400).json({ error: "patchId is required." });
  }
  try {
    const result = await applyPatch(patchId, chatId);
    res.json({ ...result, status: getCodeHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Patch application failed" });
  }
});

app.post("/api/codeheal/rollback", async (req, res) => {
  if (!isEnabled()) {
    return res.status(403).json({ error: "Code healer is disabled. Enable it first." });
  }
  const { patchId } = req.body || {};
  if (!patchId) {
    return res.status(400).json({ error: "patchId is required." });
  }
  try {
    const result = await rollbackPatch(patchId);
    res.json({ ...result, status: getCodeHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Rollback failed" });
  }
});

app.get("/api/codeheal/patches/pending", (_req, res) => {
  res.json({ patches: getPendingPatches() });
});

app.get("/api/codeheal/patches/applied", (_req, res) => {
  res.json({ patches: getAppliedPatches() });
});

app.get("/api/codeheal/patches/:patchId", (req, res) => {
  const { patchId } = req.params;
  const patch = getPatch(patchId);
  if (!patch) {
    return res.status(404).json({ error: `Patch '${patchId}' not found.` });
  }
  res.json({ patch });
});

app.get("/api/codeheal/backups", (_req, res) => {
  res.json({ backups: listBackups() });
});

// --- BUSINESS LOGIC HEALER ENDPOINTS ---

app.get("/api/business-heal/status", (_req, res) => {
  res.json({
    enabled: isBizEnabled(),
    ...getBizHealStatus(),
  });
});

app.post("/api/business-heal/enable", (_req, res) => {
  setBizEnabled(true);
  res.json({ ok: true, enabled: true });
});

app.post("/api/business-heal/disable", (_req, res) => {
  setBizEnabled(false);
  res.json({ ok: true, enabled: false });
});

app.post("/api/business-heal/scan", async (_req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  try {
    const patterns = await scanBusinessErrors();
    res.json({ patterns, count: patterns.length, status: getBizHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business error scan failed" });
  }
});

app.post("/api/business-heal/propose", async (req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  const { patternId, chatId } = req.body || {};
  if (!patternId) {
    return res.status(400).json({ error: "patternId is required." });
  }
  try {
    const result = await createBusinessProposal(patternId, chatId);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    if (!result.proposal) {
      return res.status(404).json({ error: "Proposal could not be created." });
    }
    res.json({
      proposal: result.proposal,
      requiresConfirmation: result.requiresConfirmation,
      status: getBizHealStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business proposal failed" });
  }
});

app.post("/api/business-heal/apply", async (req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  const { proposalId, chatId } = req.body || {};
  if (!proposalId) {
    return res.status(400).json({ error: "proposalId is required." });
  }
  try {
    const result = await applyBusinessProposal(proposalId, chatId);
    res.json({ ...result, status: getBizHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business proposal application failed" });
  }
});

app.post("/api/business-heal/rollback", async (req, res) => {
  if (!isBizEnabled()) {
    return res.status(403).json({ error: "Business healer is disabled. Enable it first." });
  }
  const { proposalId } = req.body || {};
  if (!proposalId) {
    return res.status(400).json({ error: "proposalId is required." });
  }
  try {
    const result = await rollbackBusinessProposal(proposalId);
    res.json({ ...result, status: getBizHealStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Business rollback failed" });
  }
});

app.get("/api/business-heal/proposals/pending", (_req, res) => {
  res.json({ proposals: getPendingProposals() });
});

app.get("/api/business-heal/proposals/applied", (_req, res) => {
  res.json({ proposals: getAppliedProposals() });
});

app.get("/api/business-heal/proposals/:proposalId", (req, res) => {
  const { proposalId } = req.params;
  const proposal = getProposal(proposalId);
  if (!proposal) {
    return res.status(404).json({ error: `Proposal '${proposalId}' not found.` });
  }
  res.json({ proposal });
});

app.get("/api/business-heal/backups", (_req, res) => {
  res.json({ backups: listBusinessBackups() });
});

// LLM Chat endpoint with persistent SQLite memory, Google Search Grounding & Tool-Calling Loop
app.post("/api/chat", chatRateLimit, async (req, res) => {
  const { message, history, enableGoogleSearch = true } = req.body;
  if (!message) {
    return res.status(400).json({ error: "Message is required." });
  }

  const useGoogleSearch = enableGoogleSearch !== false;
  const turnStartedAt = Date.now();
  try {
    // El rol resuelto (auth o Sello del Creador) eleva el prompt de Aglaia.
    const systemPrompt = buildSystemPrompt(AGLAIA_PROMPT, res.locals.aglaiaRole, creatorConfig);

    // Save User message to SQLite DB
    const userMsgId = `user-${Date.now()}`;
    const userTimestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await dbService.saveMessage(userMsgId, 'user', message, userTimestamp);
    await dbService.addAgentLog('planner', `Consulta noble recibida: "${message}"`, {
      toolName: 'OraclePlanner',
      status: 'info',
      source: 'chat'
    });

    // Map history to contents — con redacción de secretos (Redaction Engine del kernel)
    const contents: any[] = [];
    let outboundRedactions = 0;
    if (history && Array.isArray(history)) {
      history.forEach((h: any) => {
        const r = redactSecretsText(String(h.text ?? ""));
        outboundRedactions += r.redactions;
        contents.push({
          role: h.sender === "user" ? "user" : "model",
          parts: [{ text: r.output }],
        });
      });
    }
    const redactedMessage = redactSecretsText(String(message ?? ""));
    outboundRedactions += redactedMessage.redactions;
    // Con búsqueda web activa, además aplica el pipeline completo (paths, nombres, código).
    const outboundMessage = useGoogleSearch
      ? redactFullPipeline(redactedMessage.output).output
      : redactedMessage.output;
    contents.push({ role: "user", parts: [{ text: outboundMessage }] });
    if (outboundRedactions > 0) {
      await dbService.addAgentLog("planner", `🛡️ [KERNEL] Redaction aplicada al turn: ${outboundRedactions} secreto(s) eliminado(s) antes del oráculo.`, {
        toolName: "RedactionEngine", status: "success", source: "kernel_guard",
      });
    }

    const localDeclarations = [
      getSystemInfoDeclaration,
      getEleganceWisdomDeclaration,
      calculateExpressionDeclaration,
      writeScratchpadDeclaration,
      readScratchpadDeclaration,
      listScratchpadsDeclaration,
    ];

    const tools: any[] = [
      ...(useGoogleSearch ? [{ googleSearch: {} }] : []),
      { functionDeclarations: localDeclarations },
    ];

    let isFinished = false;
    const currentContents = [...contents];
    const steps: any[] = [];
    const sourceMap = new Map<string, { title: string; uri: string }>();
    const querySet = new Set<string>();
    let iterations = 0;
    let finalOutput = "";

    const llmStatus = getLlmStatus();
    if (llmStatus.provider === "openai-compatible") {
      const openAIMessages: OpenAIMessage[] = [
        { role: "system", content: systemPrompt },
        ...(Array.isArray(history)
          ? history.map((h: any) => ({
              role: (h.sender === "user" ? "user" : "assistant") as "user" | "assistant",
              content: redactSecretsText(String(h.text || "")).output,
            }))
          : []),
        { role: "user", content: outboundMessage },
      ];

      const openAITools: OpenAIToolDeclaration[] = localDeclarations.map((decl) => ({
        type: "function",
        function: {
          name: decl.name,
          description: decl.description,
          parameters: decl.parameters as Record<string, any>,
        },
      }));

      while (!isFinished && iterations < 5) {
        iterations++;
        const iterStartedAt = Date.now();
        let llmResult;
        try {
          llmResult = await callOpenAICompatibleChat({
            messages: openAIMessages,
            tools: openAITools,
          });
        } catch (toolErr: any) {
          // Fallback without tools if the uncensored/local model doesn't support tool_calls
          llmResult = await callOpenAICompatibleChat({
            messages: openAIMessages,
          });
        }

        if (llmResult.toolCalls.length > 0) {
          openAIMessages.push(llmResult.rawMessage);
          for (const tc of llmResult.toolCalls) {
            const toolStartedAt = Date.now();
            const toolResp = await fetch(`http://127.0.0.1:${PORT}/api/tools/execute`, {
              method: "POST",
              headers: internalLoopbackHeaders(),
              body: JSON.stringify({ toolName: tc.name, args: tc.args || {}, source: "chat" }),
            });
            const toolResult = await toolResp.json();
            steps.push({
              iteration: iterations,
              toolName: tc.name,
              args: tc.args,
              result: toolResult,
              durationMs: Date.now() - toolStartedAt,
            });
            openAIMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              name: tc.name,
              content: JSON.stringify(toolResult),
            });
          }
        } else {
          finalOutput = llmResult.content || "";
          isFinished = true;
        }

        await dbService.addAgentLog("planner", `Iteración ${iterations} (${llmStatus.model})`, {
          toolName: llmStatus.model,
          status: "info",
          durationMs: Date.now() - iterStartedAt,
          source: "chat",
        });
      }

      if (!finalOutput) {
        finalOutput = "He completado el análisis, aunque el modelo no devolvió texto adicional.";
      }

      const modelMsgId = `model-${Date.now()}`;
      const modelTimestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      await dbService.saveMessage(modelMsgId, "assistant", finalOutput, modelTimestamp);

      return res.json({
        text: finalOutput,
        steps,
        sources: [],
        queries: [],
        provider: llmStatus.provider,
        model: llmStatus.model,
        durationMs: Date.now() - turnStartedAt,
      });
    }

    while (!isFinished && iterations < 5) {
      iterations++;
      const iterStartedAt = Date.now();

      const response = await getAI().models.generateContent({
        model: "gemini-4-hydrogen",
        contents: currentContents,
        config: {
          systemInstruction: systemPrompt,
          tools,
          ...(useGoogleSearch ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
        },
      });

      // Extract Google Search grounding sources & queries if invoked
      const groundingMeta = response.candidates?.[0]?.groundingMetadata;
      const chunks = groundingMeta?.groundingChunks || [];
      const webQueries = groundingMeta?.webSearchQueries || [];
      let foundNewSearch = false;

      for (const q of webQueries) {
        if (q && !querySet.has(q)) {
          querySet.add(q);
          foundNewSearch = true;
        }
      }
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        if (uri && !sourceMap.has(uri)) {
          sourceMap.set(uri, {
            title: chunk.web?.title || uri,
            uri,
          });
          foundNewSearch = true;
        }
      }

      if (foundNewSearch) {
        const searchDurationMs = Math.max(1, Date.now() - iterStartedAt);
        const currentQueries = Array.from(querySet);
        const currentSources = Array.from(sourceMap.values());
        await dbService.addAgentLog(
          'tool',
          `☁️ [RED CELESTIAL] Ejecutando 'GoogleSearch' - Consultas: ${JSON.stringify(currentQueries)} (${currentSources.length} fuentes en vivo, ${searchDurationMs}ms).`,
          {
            toolName: 'GoogleSearch',
            durationMs: searchDurationMs,
            status: 'success',
            context: 'remote',
            source: 'google_search_grounding',
          }
        );
        steps.push({
          toolName: 'GoogleSearch',
          args: { queries: currentQueries },
          status: 'success',
          result: { sourcesCount: currentSources.length, sources: currentSources.slice(0, 6) },
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        });
      }

      const functionCalls = response.functionCalls;
      if (functionCalls && functionCalls.length > 0) {
        // Preserve full model turn (including thoughtSignature / server-side tool invocations)
        const modelTurn = response.candidates?.[0]?.content;
        if (modelTurn) {
          currentContents.push(modelTurn);
        }

        const functionResponses: any[] = [];
        
        for (const call of functionCalls) {
          const { name, args = {}, id } = call;
          let result: any;
          
          // Log con secretos redactados (hardening 2026-12-20: antes los args
          // sin redactar podían acabar en agent_logs en texto plano).
          await dbService.addAgentLog('tool', `Ejecutando rito '${name}' con parámetros: ${redactSecretsText(JSON.stringify(args)).output}`);
          steps.push({
            toolName: name,
            args: args,
            status: "running",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
          });

          // ─── KERNEL GUARD: Policy → Trust/Permission → (Redaction in-place de args) ───
          const gate = await guardToolCall(name, args, { source: "chat_tool" });

          if (!gate.allowed) {
            result = { error: `🛡️ Kernel bloqueó '${name}': ${gate.reason}` };
            steps[steps.length - 1].status = "error";
            steps[steps.length - 1].result = result;
          } else {
            const toolStartedAt = Date.now();
            try {
              // Dispatcher único (misma fuente que /api/tools/execute y el Mission Runner)
              result = await executeWebTool(name, args);

              const toolDurationMs = Math.max(1, Date.now() - toolStartedAt);
              const hasResultError = Boolean(result && typeof result === 'object' && 'error' in result);
              await kernelRecordOutcome(name, !hasResultError, toolDurationMs);
              await dbService.addAgentLog(
                hasResultError ? 'error' : 'info',
                `Tool '${name}' ${hasResultError ? 'failed' : 'returned'} (${toolDurationMs}ms): ${JSON.stringify(result)}`,
                {
                  toolName: name,
                  durationMs: toolDurationMs,
                  status: hasResultError ? 'error' : 'success',
                  context: 'local',
                  source: 'chat_tool'
                }
              );
              steps[steps.length - 1].status = hasResultError ? "error" : "success";
              steps[steps.length - 1].result = result;

            } catch (toolErr: any) {
              const toolDurationMs = Math.max(1, Date.now() - toolStartedAt);
              result = { error: toolErr.message || "Execution error" };
              await kernelRecordOutcome(name, false, toolDurationMs);
              await dbService.addAgentLog('error', `Tool '${name}' failed (${toolDurationMs}ms): ${result.error}`, {
                toolName: name,
                durationMs: toolDurationMs,
                status: 'error',
                context: 'local',
                source: 'chat_tool'
              });
              steps[steps.length - 1].status = "error";
              steps[steps.length - 1].result = result;
            }
          }

          functionResponses.push({
            functionResponse: {
              id,
              name,
              response: { output: result },
            },
          });
        }

        // Add tool response turn preserving hybrid server-side tool invocation history
        currentContents.push({
          role: "user",
          parts: functionResponses,
        });

      } else {
        finalOutput = response.text || "";
        isFinished = true;
      }
    }

    if (!finalOutput) {
      finalOutput = "Aglaia ha experimentado una pausa contemplativa excesiva. Retorne su consulta con brevedad.";
    }

    const groundingSources = Array.from(sourceMap.values());
    const searchQueries = Array.from(querySet);

    // Save Assistant response to SQLite DB
    const turnDurationMs = Math.max(1, Date.now() - turnStartedAt);
    const assistantMsgId = `assistant-${Date.now()}`;
    const assistantTimestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await dbService.saveMessage(
      assistantMsgId,
      'assistant',
      finalOutput,
      assistantTimestamp,
      groundingSources,
      searchQueries
    );
    await dbService.addAgentLog('planner', `Veredicto completado con esplendor (${turnDurationMs}ms).`, {
      toolName: 'OraclePlanner',
      durationMs: turnDurationMs,
      status: 'success',
      context: 'remote',
      source: 'chat_turn'
    });

    res.json({
      text: finalOutput,
      agentSteps: steps,
      sources: groundingSources,
      searchQueries,
    });
  } catch (err: any) {
    console.error("🔱 Aglaia API Error:", err);
    res.status(500).json({ error: err.message || "La conexión con la divinidad de Aglaia se ha atenuado." });
  }
});

// Text-to-Speech Endpoint using gemini-3.1-flash-tts-preview
app.post("/api/speak", speakRateLimit, async (req, res) => {
  const { text, voice = "Kore" } = req.body;
  if (!text) {
    return res.status(400).json({ error: "Text is required to generate speech." });
  }

  try {
    const response = await getAI().models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: `Say in a slow, calm, majestic, aristocratic, and formal inflection: ${text}` }] }],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      res.json({ audio: base64Audio });
    } else {
      res.status(500).json({ error: "No audio stream returned from Gemini TTS." });
    }
  } catch (err: any) {
    console.error("🦞 TTS Error:", err);
    res.status(500).json({ error: err.message || "Failed to generate speech." });
  }
});

// Simulate simulated message on another platform
app.post("/api/simulate-webhook", webhookRateLimit, async (req, res) => {
  const { text, platform, sender } = req.body;
  if (!text || !platform) {
    return res.status(400).json({ error: "Text and platform are required." });
  }

  try {
    const formattedSender = sender || "UserBob";
    const prompt = `Simulation on Platform: [${platform.toUpperCase()}]. User ${formattedSender} says: "${text}". Give Aglaia's reply acting in context of this digital linkage message.`;
    
    const response = await getAI().models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        systemInstruction: `${AGLAIA_PROMPT} Keep it extremely brief as it's a chat platform message response.`,
        tools: [{ googleSearch: {} }],
      },
    });

    res.json({
      replyText: response.text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    });
  } catch (err: any) {
    console.error("🦞 Webhook Simulation Error:", err);
    res.status(500).json({ error: err.message || "Failed to simulate webhook." });
  }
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
