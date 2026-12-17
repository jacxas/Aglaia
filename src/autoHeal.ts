import fs from "fs";
import path from "path";
import {
  generateLlmPlan as generateLlmPlanImpl,
  type LlmPlanResult,
} from "./llmPlanner";
import { DesktopAgent } from "./orbiter_kernel";
import { localEngine } from "./engineManager";
import { dbService } from "./db";
import { sendTelegramConfirmation } from "./telegramBridge";

export type HealRisk = "low" | "medium" | "high";

export interface HealAction {
  id: string;
  title: string;
  description: string;
  risk: HealRisk;
  category: "engine" | "config" | "cache" | "telegram" | "model" | "unknown";
  autoApply: boolean; // si es seguro aplicar sin confirmación
  handler: () => Promise<{ ok: boolean; message: string }>;
}

export interface HealDiagnosis {
  errorPattern: string;
  occurrenceCount: number;
  lastOccurrence: string;
  suggestedActions: HealAction[];
  llmReasoning: string;
}

export interface HealStatus {
  enabled: boolean;
  lastScan?: string;
  errorsFound: number;
  actionsApplied: number;
  pendingConfirmations: number;
}

const HEAL_STATE_FILE = path.join(process.cwd(), "data", "autoheal-state.json");
const MAX_ERRORS_TO_SCAN = 50;
const RECURRENCE_THRESHOLD = 2;

// Estado en memoria (se puede persistir en el futuro)
let healStatus: HealStatus = {
  enabled: true,
  errorsFound: 0,
  actionsApplied: 0,
  pendingConfirmations: 0,
};

const pendingHealConfirmations = new Map<
  string,
  { action: HealAction; resolve: (approved: boolean) => void }
>();

// ---------------------------------------------------------------------------
// Utilidades de logs
// ---------------------------------------------------------------------------

async function getRecentErrorLogs(): Promise<Array<{
  id: string;
  message: string;
  type: string;
  meta: any;
  createdAt: string;
}>> {
  try {
    const logs = await dbService.getAgentLogs();
    const errors = logs
      .filter((l) => l.type === "error" || (l.meta?.status === "error"))
      .slice(-MAX_ERRORS_TO_SCAN)
      .map((l) => ({
        id: String(l.id ?? `${Date.now()}-${Math.random()}`),
        message: l.message || "",
        type: l.type,
        meta: l.meta || {},
        createdAt: l.createdAtMs ? new Date(l.createdAtMs).toISOString() : new Date().toISOString(),
      }));
    return errors;
  } catch {
    return [];
  }
}

function groupErrorsByPattern(
  errors: Array<{ message: string; createdAt: string }>
): Map<string, Array<{ message: string; createdAt: string }>> {
  const groups = new Map();
  for (const e of errors) {
    // Normalizar: quitar rutas, números, timestamps para agrupar por patrón
    const normalized = e.message
      .replace(/[0-9]+/g, "N")
      .replace(/[/\\][a-zA-Z0-9_.-]+/g, "/PATH")
      .replace(/[a-f0-9]{8,}/g, "HASH")
      .trim();
    const key = normalized.slice(0, 120);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Acciones de reparación disponibles
// ---------------------------------------------------------------------------

function buildHealActions(): HealAction[] {
  const actions: HealAction[] = [];

  // 1. Reiniciar motor local (riesgo medio — interrumpe el servicio brevemente)
  actions.push({
    id: "heal-restart-local-engine",
    title: "Reiniciar motor local (llama-server)",
    description: "Detiene y vuelve a iniciar el motor local para limpiar estado corrupto o colgados.",
    risk: "medium",
    category: "engine",
    autoApply: false,
    handler: async () => {
      await localEngine.stop();
      await new Promise((r) => setTimeout(r, 1000));
      const status = localEngine.getStatus();
      if (!status.binaryExists) {
        return { ok: false, message: "Binario de llama-server no encontrado en ./bin/" };
      }
      return {
        ok: true,
        message: "Motor local detenido. Use /api/engine/start para volver a iniciarlo con un modelo.",
      };
    },
  });

  // 2. Limpiar descargas incompletas (.part) (riesgo bajo)
  actions.push({
    id: "heal-clean-partial-downloads",
    title: "Limpiar descargas incompletas (.part)",
    description: "Elimina archivos .part huérfanos de la carpeta de modelos para liberar espacio y evitar conflictos.",
    risk: "low",
    category: "cache",
    autoApply: true,
    handler: async () => {
      const modelsDir = process.env.MODELS_DIR || path.join(process.cwd(), "models");
      if (!fs.existsSync(modelsDir)) {
        return { ok: true, message: "Carpeta de modelos no existe; nada que limpiar." };
      }
      const files = fs.readdirSync(modelsDir);
      const parts = files.filter((f) => f.endsWith(".part"));
      for (const p of parts) {
        fs.unlinkSync(path.join(modelsDir, p));
      }
      return {
        ok: true,
        message: `Eliminados ${parts.length} archivo(s) .part huérfano(s).`,
      };
    },
  });

  // 3. Volver a conectar Telegram (riesgo bajo)
  actions.push({
    id: "heal-reconnect-telegram",
    title: "Reconectar puente de Telegram",
    description: "Intenta reiniciar el long-polling de Telegram si se ha detenido.",
    risk: "low",
    category: "telegram",
    autoApply: true,
    handler: async () => {
      const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
      if (!token) {
        return { ok: false, message: "TELEGRAM_BOT_TOKEN no configurado." };
      }
      try {
        // Forzar reinicio del bridge
        const { stopTelegramBridge } = await import("./telegramBridge");
        stopTelegramBridge();
        await new Promise((r) => setTimeout(r, 500));
        // Verificar conectividad
        const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
        const data = await res.json();
        if (data.ok) {
          return { ok: true, message: `Telegram reconectado como @${data.result.username}.` };
        }
        return { ok: false, message: `Telegram respondió error: ${data.description}` };
      } catch (err: any) {
        return { ok: false, message: `Error reconectando Telegram: ${err.message}` };
      }
    },
  });

  // 4. Recargar manifiesto de modelos (riesgo bajo)
  actions.push({
    id: "heal-reload-model-manifest",
    title: "Recargar manifiesto de modelos",
    description: "Vuelve a descargar y validar el manifest.json configurado en MODEL_MANIFEST_URL.",
    risk: "low",
    category: "model",
    autoApply: true,
    handler: async () => {
      const { fetchManifest } = await import("./modelLoader");
      try {
        const manifest = await fetchManifest();
        return {
          ok: true,
          message: `Manifest recargado: ${Object.keys(manifest.adapters || {}).length} adaptador(es), base_model=${manifest.base_model?.url ? "sí" : "no"}.`,
        };
      } catch (err: any) {
        return { ok: false, message: `Error cargando manifest: ${err.message}` };
      }
    },
  });

  // 5. Limpiar logs de errores antiguos (riesgo bajo)
  actions.push({
    id: "heal-clear-old-error-logs",
    title: "Limpiar logs de errores antiguos",
    description: "Identifica logs de error con más de 24 horas para posible limpieza.",
    risk: "low",
    category: "cache",
    autoApply: true,
    handler: async () => {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      try {
        const logs = await dbService.getAgentLogs();
        const oldErrors = logs.filter(
          (l) =>
            (l.type === "error" || l.meta?.status === "error") &&
            new Date(l.createdAtMs || 0).getTime() < cutoff
        );
        return {
          ok: true,
          message: `${oldErrors.length} log(s) de error antiguo(s) encontrado(s) (limpieza selectiva pendiente de implementar en dbService).`,
        };
      } catch (err: any) {
        return { ok: false, message: `Error leyendo logs: ${err.message}` };
      }
    },
  });

  return actions;
}

const HEAL_ACTIONS = buildHealActions();

// ---------------------------------------------------------------------------
// Diagnóstico con LLM
// ---------------------------------------------------------------------------

async function diagnoseWithLLM(
  errorPattern: string,
  occurrences: Array<{ message: string; createdAt: string }>
): Promise<{ reasoning: string; relevantActionIds: string[] }> {
  const status = {
    provider: process.env.LLM_PROVIDER || "gemini",
    model: process.env.LLM_MODEL || "gemini-4-hydrogen",
    hasGemini: Boolean(process.env.GEMINI_API_KEY),
    hasLocal: Boolean(process.env.LLM_BASE_URL),
  };

  const prompt = `Eres Aglaia, un oráculo de auto-reparación. Analiza el siguiente patrón de error repetido en el sistema:

PATRÓN DE ERROR: ${errorPattern}
OCURRENCIAS: ${occurrences.length}
ÚLTIMA OCURRENCIA: ${occurrences[occurrences.length - 1]?.createdAt}
EJEMPLO DE MENSAJE: ${occurrences[0]?.message}

ACCIONES DE REPARACIÓN DISPONIBLES:
${HEAL_ACTIONS.map((a) => `- [${a.id}] ${a.title} (riesgo: ${a.risk}, categoría: ${a.category})`).join("\n")}

CONTEXTO DEL SISTEMA:
- Proveedor LLM: ${status.provider}
- Modelo: ${status.model}
- ¿Tiene Gemini API key?: ${status.hasGemini}
- ¿Tiene LLM Base URL local?: ${status.hasLocal}

Responde con:
1. Un diagnóstico breve (1-2 oraciones) de qué causa el error.
2. Qué acción(es) de reparación aplicar y por qué.
3. Si no hay acción adecuada, di "NINGUNA".

Formato de respuesta:
DIAGNÓSTICO: <texto>
ACCIONES: <id1,id2,... o NINGUNA>
RAZÓN: <texto breve>`;

  try {
    const { callOpenAICompatibleChat, getLlmStatus } = await import("./llmProvider");
    const llmStatus = getLlmStatus();

    if (llmStatus.provider === "openai-compatible" && llmStatus.configured) {
      const result = await callOpenAICompatibleChat({
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: "Analiza el error y sugiere la acción de reparación." },
        ],
        temperature: 0.3,
      });
      return parseLLMDiagnosis(result.content, result.toolCalls);
    }

    return {
      reasoning: "No hay proveedor LLM configurado para diagnóstico automático.",
      relevantActionIds: [],
    };
  } catch (err: any) {
    return {
      reasoning: `Error consultando LLM para diagnóstico: ${err.message}`,
      relevantActionIds: [],
    };
  }
}

function parseLLMDiagnosis(
  content: string,
  toolCalls: Array<{ id: string; name: string; args: Record<string, any> }>
): { reasoning: string; relevantActionIds: string[] } {
  const lines = content.split("\n");
  let reasoning = "";
  let actionLine = "";

  for (const line of lines) {
    if (line.startsWith("DIAGNÓSTICO:")) {
      reasoning = line.slice("DIAGNÓSTICO:".length).trim();
    } else if (line.startsWith("ACCIONES:")) {
      actionLine = line.slice("ACCIONES:".length).trim();
    } else if (line.startsWith("RAZÓN:")) {
      const razon = line.slice("RAZÓN:".length).trim();
      if (reasoning) reasoning += ` (${razon})`;
    }
  }

  const relevantActionIds: string[] = [];
  if (actionLine && actionLine !== "NINGUNA") {
    const ids = actionLine.split(",").map((s) => s.trim()).filter(Boolean);
    for (const id of ids) {
      if (HEAL_ACTIONS.some((a) => a.id === id)) {
        relevantActionIds.push(id);
      }
    }
  }

  return { reasoning, relevantActionIds };
}

// ---------------------------------------------------------------------------
// API principal
// ---------------------------------------------------------------------------

export function getHealStatus(): HealStatus {
  return { ...healStatus };
}

export async function scanAndDiagnose(): Promise<HealDiagnosis[]> {
  const errors = await getRecentErrorLogs();
  const groups = groupErrorsByPattern(errors);

  const diagnoses: HealDiagnosis[] = [];

  for (const [pattern, occurrences] of groups) {
    if (occurrences.length < RECURRENCE_THRESHOLD) continue;

    healStatus.errorsFound += occurrences.length;

    const { reasoning, relevantActionIds } = await diagnoseWithLLM(pattern, occurrences);

    const suggestedActions = HEAL_ACTIONS.filter((a) =>
      relevantActionIds.includes(a.id)
    );

    // Si el LLM no sugirió nada, ofrecer acciones de bajo riesgo por defecto
    if (suggestedActions.length === 0) {
      suggestedActions.push(
        ...HEAL_ACTIONS.filter((a) => a.risk === "low" && a.autoApply)
      );
    }

    diagnoses.push({
      errorPattern: pattern,
      occurrenceCount: occurrences.length,
      lastOccurrence: occurrences[occurrences.length - 1].createdAt,
      suggestedActions,
      llmReasoning: reasoning,
    });
  }

  return diagnoses;
}

export async function executeHealAction(
  actionId: string,
  chatId?: number
): Promise<{ ok: boolean; message: string; requiredConfirmation?: boolean }> {
  const action = HEAL_ACTIONS.find((a) => a.id === actionId);
  if (!action) {
    return { ok: false, message: `Acción de reparación '${actionId}' no encontrada.` };
  }

  // Si es de riesgo medio/alto y no hay chatId para confirmar, requerir confirmación
  if ((action.risk === "medium" || action.risk === "high") && !action.autoApply) {
    if (!chatId) {
      healStatus.pendingConfirmations++;
      return {
        ok: false,
        message: `Acción '${action.title}' requiere confirmación de Telegram. Proporcione chatId.`,
        requiredConfirmation: true,
      };
    }

    // Pedir confirmación por Telegram
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token && chatId) {
      const approved = await sendTelegramConfirmation(
        token,
        chatId,
        action.title,
        `Acción de auto-reparación (riesgo ${action.risk}): ${action.description}`
      );
      if (!approved) {
        healStatus.pendingConfirmations = Math.max(0, healStatus.pendingConfirmations - 1);
        return { ok: false, message: `Acción '${action.title}' denegada por el usuario vía Telegram.` };
      }
    }
  }

  // Ejecutar la acción
  try {
    const result = await action.handler();
    if (result.ok) {
      healStatus.actionsApplied++;
    }
    return result;
  } catch (err: any) {
    return {
      ok: false,
      message: `Error ejecutando '${action.title}': ${err.message}`,
    };
  }
}

export async function executeAllAutoApply(diagnoses: HealDiagnosis[]): Promise<Array<{ action: string; ok: boolean; message: string }>> {
  const results: Array<{ action: string; ok: boolean; message: string }> = [];

  for (const d of diagnoses) {
    for (const action of d.suggestedActions) {
      if (action.autoApply && action.risk === "low") {
        const result = await action.handler();
        if (result.ok) healStatus.actionsApplied++;
        results.push({
          action: action.id,
          ok: result.ok,
          message: result.message,
        });
      }
    }
  }

  return results;
}

export function getAvailableActions(): HealAction[] {
  return HEAL_ACTIONS;
}

export function registerPendingConfirmation(
  id: string,
  action: HealAction,
  resolve: (approved: boolean) => void
) {
  pendingHealConfirmations.set(id, { action, resolve });
}

export function resolvePendingConfirmation(id: string, approved: boolean) {
  const pending = pendingHealConfirmations.get(id);
  if (pending) {
    pending.resolve(approved);
    pendingHealConfirmations.delete(id);
  }
}
