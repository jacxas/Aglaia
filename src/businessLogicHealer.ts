import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import {
  callOpenAICompatibleChat,
  callLlmText,
  getLlmStatus,
  OpenAIMessage,
} from "./llmProvider";
import { sendTelegramConfirmation } from "./telegramBridge";
import { dbService } from "./db";

export type BusinessHealPatchStatus =
  | "pending"
  | "approved"
  | "denied"
  | "applied"
  | "failed"
  | "rolled_back";

export interface BusinessErrorPattern {
  id: string;
  toolName: string;
  actionName?: string;
  errorMessage: string;
  occurrenceCount: number;
  firstSeen: string;
  lastSeen: string;
  affectedUsers: number;
  severity: "low" | "medium" | "high" | "critical";
  contextKeys: string[]; // claves de args que aparecen en los errores
}

export interface BusinessHealProposal {
  id: string;
  patternId: string;
  title: string;
  description: string;
  reasoning: string;
  proposedCode: string;
  targetFile: string;
  targetFunction?: string;
  riskLevel: "low" | "medium" | "high";
  confidence: number; // 0-100
  createdAt: string;
  status: BusinessHealPatchStatus;
  appliedAt?: string;
  rollbackAt?: string;
  backupPath?: string;
  autoApply: boolean;
}

export interface BusinessHealStatus {
  enabled: boolean;
  patternsFound: number;
  proposalsPending: number;
  proposalsApplied: number;
  proposalsRolledBack: number;
  lastScan?: string;
}

// Archivos protegidos: nunca se modifican automáticamente por el business healer
const PROTECTED_FILES = new Set([
  "package.json",
  "package-lock.json",
  ".env",
  ".env.example",
  ".gitignore",
  "tsconfig.json",
  "vite.config.ts",
  "Dockerfile",
  "docker-compose.yml",
  ".prettierrc",
  ".eslintrc",
  "index.html",
  "src/db.ts", // la base de datos es crítica, no tocarla sin revisión humana exhaustiva
  "src/telegramBridge.ts", // el puente de Telegram es crítico para confirmaciones
]);

const PATCHES_DIR = path.join(process.cwd(), "data", "business-heal-patches");
const BACKUPS_DIR = path.join(process.cwd(), "data", "business-heal-backups");
const MAX_ERRORS_TO_ANALYZE = 100;
const RECURRENCE_THRESHOLD = 2;

// Estado en memoria
let healStatus: BusinessHealStatus = {
  enabled: true,
  patternsFound: 0,
  proposalsPending: 0,
  proposalsApplied: 0,
  proposalsRolledBack: 0,
};

const pendingProposals = new Map<string, BusinessHealProposal>();
const appliedProposals = new Map<string, BusinessHealProposal>();

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function ensureDirs(): void {
  if (!fs.existsSync(PATCHES_DIR)) {
    fs.mkdirSync(PATCHES_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

export function isProtectedFile(filePath: string): boolean {
  const basename = path.basename(filePath);
  if (PROTECTED_FILES.has(basename)) return true;
  const normalized = filePath.split(path.sep).filter(Boolean);
  const hasSrcOrComponents = normalized.some(
    (part) => part === "src" || part === "components"
  );
  if (!hasSrcOrComponents) return true;
  return false;
}

function getTimestamp(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Análisis de errores de negocio desde agentLogs
// ---------------------------------------------------------------------------

interface RawAgentLog {
  id: string | number;
  type: string;
  message: string;
  meta?: any;
  createdAtMs?: number;
}

export async function scanBusinessErrors(): Promise<BusinessErrorPattern[]> {
  try {
    const logs = await dbService.getAgentLogs();
    const errorLogs = logs.filter(
      (l) => l.type === "error" || (l.meta?.status === "error")
    );

    // Agrupar por herramienta + patrón de error
    const groups = new Map<string, RawAgentLog[]>();
    for (const log of errorLogs) {
      const toolName = log.meta?.toolName || "unknown";
      const actionName = (log.meta as any)?.actionName || "general";
      const errorMsg = log.message || "";

      // Normalizar el mensaje para agrupar patrones similares
      const normalizedMsg = errorMsg
        .replace(/[0-9]+/g, "N")
        .replace(/[\\][/\\][a-zA-Z0-9_.-]+/g, "/PATH")
        .replace(/[a-f0-9]{8,}/g, "HASH")
        .replace(/`.+`/g, "VALUE")
        .trim();

      const key = `${toolName}::${actionName}::${normalizedMsg.slice(0, 150)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(log);
    }

    const patterns: BusinessErrorPattern[] = [];
    const now = Date.now();

    for (const [key, groupLogs] of groups) {
      if (groupLogs.length < RECURRENCE_THRESHOLD) continue;

      const parts = key.split("::");
      const toolName = parts[0] || "unknown";
      const actionName = parts[1] || "general";
      const errorMessages = groupLogs.map((l) => l.message || "");
      const mostCommonMsg =
        errorMessages.sort((a, b) => {
          const ca = errorMessages.filter((x) => x === a).length;
          const cb = errorMessages.filter((x) => x === b).length;
          return cb - ca;
        })[0] || "";

      const affectedUsers = new Set(
        groupLogs.map((l) => (l.meta as any)?.chatId || (l.meta as any)?.userId || "unknown")
      ).size;

      // Extraer claves de contexto relevantes de los argumentos
      const contextKeys = new Set<string>();
      for (const log of groupLogs) {
        const args = (log.meta as any)?.args || {};
        if (typeof args === "object" && args !== null) {
          for (const k of Object.keys(args)) {
            contextKeys.add(k);
          }
        }
      }

      // Determinar severidad basada en frecuencia y tipo de error
      let severity: "low" | "medium" | "high" | "critical" = "low";
      if (groupLogs.length >= 10) severity = "high";
      else if (groupLogs.length >= 5) severity = "medium";
      if (mostCommonMsg.toLowerCase().includes("critical")) severity = "critical";
      if (mostCommonMsg.toLowerCase().includes("permission denied")) severity = "high";

      const firstSeen = groupLogs.reduce(
        (earliest, l) =>
          (l.createdAtMs || 0) < (earliest.createdAtMs || 0) ? l : earliest
      );
      const lastSeen = groupLogs.reduce(
        (latest, l) =>
          (l.createdAtMs || 0) > (latest.createdAtMs || 0) ? l : latest
      );

      patterns.push({
        id: `biz-${toolName}-${actionName}-${Date.now()}`,
        toolName: toolName === "unknown" ? "general" : toolName,
        actionName: actionName === "general" ? undefined : actionName,
        errorMessage: mostCommonMsg,
        occurrenceCount: groupLogs.length,
        firstSeen: new Date(firstSeen.createdAtMs || now).toISOString(),
        lastSeen: new Date(lastSeen.createdAtMs || now).toISOString(),
        affectedUsers,
        severity,
        contextKeys: Array.from(contextKeys),
      });
    }

    // Ordenar por severidad y frecuencia
    patterns.sort((a, b) => {
      const sevOrder = { critical: 4, high: 3, medium: 2, low: 1 };
      const sevDiff = sevOrder[b.severity] - sevOrder[a.severity];
      if (sevDiff !== 0) return sevDiff;
      return b.occurrenceCount - a.occurrenceCount;
    });

    healStatus.patternsFound = patterns.length;
    healStatus.lastScan = getTimestamp();
    return patterns;
  } catch (err: any) {
    console.error("[BusinessHeal] Error scanning business errors:", err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Generar propuesta de mejora con LLM
// ---------------------------------------------------------------------------

async function generateBusinessImprovement(
  pattern: BusinessErrorPattern
): Promise<{
  title: string;
  description: string;
  reasoning: string;
  proposedCode: string;
  targetFile: string;
  targetFunction?: string;
  confidence: number;
  riskLevel: "low" | "medium" | "high";
} | null> {
  const llmStatus = getLlmStatus();

  if (!llmStatus.configured) {
    return null;
  }

  // Buscar el archivo donde está definida la herramienta
  const targetFile = findToolDefinitionFile(pattern.toolName);
  if (!targetFile || isProtectedFile(targetFile)) {
    return null;
  }

  const fileContent = fs.existsSync(targetFile)
    ? fs.readFileSync(targetFile, "utf8")
    : "";

  const prompt = `Eres Aglaia, un experto en mejora de lógica de negocio para sistemas de IA autónomos. Analiza este patrón de error recurrente en producción y propón una mejora de código que lo prevenga.

PATRÓN DE ERROR EN PRODUCCIÓN:
- Herramienta: ${pattern.toolName}
- Acción: ${pattern.actionName || "general"}
- Mensaje de error: ${pattern.errorMessage}
- Ocurrencias: ${pattern.occurrenceCount}
- Usuarios afectados: ${pattern.affectedUsers}
- Claves de contexto: ${pattern.contextKeys.join(", ") || "(ninguna)"}
- Primera ocurrencia: ${pattern.firstSeen}
- Última ocurrencia: ${pattern.lastSeen}
- Severidad: ${pattern.severity}

ARCHIVO OBJETIVO: ${targetFile}
CODIGO ACTUAL (primeras 200 líneas):
${addLineNumbers(fileContent.slice(0, 5000))}

TAREA: Propón una mejora de código que prevenga este error. No solo arregles el síntoma, mejora la lógica para que no vuelva a suceder. Ejemplos de mejoras válidas:
- Agregar validación de parámetros antes de ejecutar
- Agregar manejo de casos edge (null, undefined, strings vacíos)
- Agregar reintentos con backoff exponencial
- Agregar circuit breaker para llamadas fallidas
- Agregar logging más descriptivo para depuración futura
- Agregar validación de precondiciones

Responde EXCLUSIVAMENTE en este formato:

TITULO: <título descriptivo de la mejora>
DESCRIPCION: <qué hace la mejora y por qué previene el error>
RAZONAMIENTO: <explicación técnica de cómo funciona la solución>
ARCHIVO: ${targetFile}
FUNCION: <nombre de la función a modificar, o "general" si afecta a varias>
CODIGO: <código COMPLETO del archivo modificado>
CONFIANZA: <0-100>
RIESGO: <low/medium/high - bajo si es solo validación, alto si cambia lógica crítica>

Requisitos:
- El CODIGO debe ser el archivo COMPLETO, no un fragmento.
- No rompas la API existente de la herramienta.
- Mantén retrocompatibilidad.
- Si no estás seguro, pon CONFIANZA: 0 y RIESGO: high.`;

  const messages: OpenAIMessage[] = [
    { role: "system", content: prompt },
    {
      role: "user",
      content: `Propón una mejora de lógica para ${pattern.toolName} que prevenga: ${pattern.errorMessage}`,
    },
  ];

  try {
    if (llmStatus.provider === "gemini") {
      // Fase 3: Gemini real via REST (key por header, no en la URL).
      const { text } = await callLlmText({
        systemPrompt: prompt,
        userPrompt: `Propón una mejora de lógica para ${pattern.toolName} que prevenga: ${pattern.errorMessage}`,
        temperature: 0.3,
      });
      return parseBusinessProposal(text, pattern, targetFile);
    }

    const result = await callOpenAICompatibleChat({
      messages,
      temperature: 0.3,
    });

    return parseBusinessProposal(result.content, pattern, targetFile);
  } catch (err: any) {
    console.error("[BusinessHeal] LLM error:", err);
    return null;
  }
}

function findToolDefinitionFile(toolName: string): string | null {
  // Buscar en src/ archivos que puedan definir la herramienta
  const srcDir = path.join(process.cwd(), "src");
  if (!fs.existsSync(srcDir)) return null;

  const candidates: string[] = [];
  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
        candidates.push(fullPath);
      }
    }
  };
  walk(srcDir);

  for (const file of candidates) {
    try {
      const content = fs.readFileSync(file, "utf8");
      if (
        content.includes(toolName) &&
        (content.includes("handler") || content.includes("register") || content.includes("tool"))
      ) {
        return file;
      }
    } catch {}
  }

  return null;
}

function addLineNumbers(content: string): string {
  const lines = content.split("\n");
  return lines
    .map((line, i) => `${String(i + 1).padStart(4, "0")}: ${line}`)
    .join("\n");
}

function parseBusinessProposal(
  content: string,
  pattern: BusinessErrorPattern,
  targetFile: string
): {
  title: string;
  description: string;
  reasoning: string;
  proposedCode: string;
  targetFile: string;
  targetFunction?: string;
  confidence: number;
  riskLevel: "low" | "medium" | "high";
} | null {
  const titleMatch = content.match(/TITULO:\s*([\s\S]*?)(?=DESCRIPCION:|$)/i);
  const descMatch = content.match(/DESCRIPCION:\s*([\s\S]*?)(?=RAZONAMIENTO:|$)/i);
  const reasonMatch = content.match(/RAZONAMIENTO:\s*([\s\S]*?)(?=ARCHIVO:|$)/i);
  const fileMatch = content.match(/ARCHIVO:\s*([\s\S]*?)(?=FUNCION:|$)/i);
  const funcMatch = content.match(/FUNCION:\s*([\s\S]*?)(?=CODIGO:|$)/i);
  const codeMatch = content.match(/CODIGO:\s*([\s\S]*?)(?=CONFIANZA:|$)/i);
  const confMatch = content.match(/CONFIANZA:\s*(\d+)/i);
  const riskMatch = content.match(/RIESGO:\s*(low|medium|high)/i);

  const confidence = confMatch ? parseInt(confMatch[1], 10) : 0;
  if (confidence < 30) return null;

  const proposedCode = codeMatch ? codeMatch[1].trim() : "";
  if (!proposedCode) return null;

  return {
    title: titleMatch ? titleMatch[1].trim() : "Mejora de lógica de negocio",
    description: descMatch ? descMatch[1].trim() : "",
    reasoning: reasonMatch ? reasonMatch[1].trim() : "",
    proposedCode,
    targetFile: fileMatch ? fileMatch[1].trim() : targetFile,
    targetFunction: funcMatch ? funcMatch[1].trim() : undefined,
    confidence,
    riskLevel: (riskMatch?.[1] as "low" | "medium" | "high") || "medium",
  };
}

// ---------------------------------------------------------------------------
// Crear propuesta de negocio
// ---------------------------------------------------------------------------

export async function createBusinessProposal(
  patternId: string,
  chatId?: number
): Promise<{
  proposal: BusinessHealProposal | null;
  error?: string;
  requiresConfirmation: boolean;
}> {
  const patterns = await scanBusinessErrors();
  const pattern = patterns.find((p) => p.id === patternId);
  if (!pattern) {
    return { proposal: null, error: `Patrón '${patternId}' no encontrado.`, requiresConfirmation: false };
  }

  const improvement = await generateBusinessImprovement(pattern);
  if (!improvement) {
    return {
      proposal: null,
      error: "El LLM no generó una propuesta confiable o no se encontró el archivo objetivo.",
      requiresConfirmation: false,
    };
  }

  if (isProtectedFile(improvement.targetFile)) {
    return {
      proposal: null,
      error: `El archivo '${improvement.targetFile}' está protegido y no puede ser modificado automáticamente.`,
      requiresConfirmation: false,
    };
  }

  const filePath = path.join(process.cwd(), improvement.targetFile);
  if (!fs.existsSync(filePath)) {
    return { proposal: null, error: `El archivo '${improvement.targetFile}' no existe.`, requiresConfirmation: false };
  }

  const originalContent = fs.readFileSync(filePath, "utf8");

  const proposal: BusinessHealProposal = {
    id: `bizpatch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    patternId,
    title: improvement.title,
    description: improvement.description,
    reasoning: improvement.reasoning,
    proposedCode: improvement.proposedCode,
    targetFile: improvement.targetFile,
    targetFunction: improvement.targetFunction,
    riskLevel: improvement.riskLevel,
    confidence: improvement.confidence,
    createdAt: getTimestamp(),
    status: "pending",
    autoApply: false,
  };

  ensureDirs();
  pendingProposals.set(proposal.id, proposal);
  healStatus.proposalsPending = pendingProposals.size;

  if (chatId) {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token) {
      const approved = await sendTelegramConfirmation(
        token,
        chatId,
        `Auto-heal de lógica: ${pattern.toolName}`,
        `Patrón: ${pattern.errorMessage}\nUsuarios afectados: ${pattern.affectedUsers}\nOcurrencias: ${pattern.occurrenceCount}\n\nPropuesta: ${improvement.title}\nRazonamiento: ${improvement.reasoning}\nRiesgo: ${improvement.riskLevel}\n\n¿Aplicar esta mejora de lógica?`
      );
      if (approved) {
        proposal.status = "approved";
        return { proposal, requiresConfirmation: false };
      } else {
        proposal.status = "denied";
        return { proposal, requiresConfirmation: false };
      }
    }
  }

  return { proposal, requiresConfirmation: true };
}

// ---------------------------------------------------------------------------
// Aplicar propuesta con verificación
// ---------------------------------------------------------------------------

export async function applyBusinessProposal(
  proposalId: string,
  chatId?: number
): Promise<{
  ok: boolean;
  message: string;
  rolledBack?: boolean;
}> {
  const proposal =
    pendingProposals.get(proposalId) || appliedProposals.get(proposalId);
  if (!proposal) {
    return { ok: false, message: `Propuesta '${proposalId}' no encontrada.` };
  }

  if (proposal.status === "applied") {
    return { ok: true, message: "La propuesta ya fue aplicada previamente." };
  }
  if (proposal.status === "denied") {
    return { ok: false, message: "La propuesta fue denegada." };
  }

  if (!proposal.autoApply && !chatId) {
    return {
      ok: false,
      message: "Esta propuesta requiere confirmación de Telegram. Proporcione chatId.",
    };
  }

  if (chatId && proposal.status === "pending") {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const autoApprove = process.env.AGLAIA_HEALERS_AUTOAPPROVE === "1";
    if (!token && !autoApprove) {
      // Hardening 2026-12-21 (fail-closed): sin token de Telegram la
      // confirmación se saltaba y la propuesta del LLM se aplicaba con un
      // chatId cualquiera del body. Exige confirmación real u opt-in explícito.
      return {
        ok: false,
        message:
          "Confirmación imposible: TELEGRAM_BOT_TOKEN no está configurado y AGLAIA_HEALERS_AUTOAPPROVE no está activo. " +
          "La propuesta NO se aplica (fail-closed). Configura Telegram o define AGLAIA_HEALERS_AUTOAPPROVE=1.",
      };
    }
    if (token) {
      const approved = await sendTelegramConfirmation(
        token,
        chatId,
        `Aplicar mejora de lógica: ${proposal.title}`,
        proposal.reasoning
      );
      if (!approved) {
        proposal.status = "denied";
        return { ok: false, message: "Propuesta denegada por el usuario vía Telegram." };
      }
    }
  }

  proposal.status = "approved";

  ensureDirs();
  const backupName = `${path.basename(proposal.targetFile)}.biz-${Date.now()}.bak`;
  const backupPath = path.join(BACKUPS_DIR, backupName);
  // Hardening 2026-12-21: el backup debe contener el ORIGINAL. Antes se
  // escribía proposedCode primero y solo después se sobreescribía con el
  // original: si la lectura fallaba, el backup quedaba envenenado con el
  // código propuesto (rollback imposible).
  const originalContent = fs.readFileSync(path.join(process.cwd(), proposal.targetFile), "utf8");
  fs.writeFileSync(backupPath, originalContent);
  proposal.backupPath = backupPath;

  try {
    // Escribir el código propuesto
    fs.writeFileSync(path.join(process.cwd(), proposal.targetFile), proposal.proposedCode);

    // Verificar que el build siga funcionando
    try {
      execSync("npx tsc --noEmit", {
        cwd: process.cwd(),
        stdio: ["pipe", "pipe", "pipe"],
        timeout: 60_000,
        encoding: "utf8",
      });
    } catch (err: any) {
      // Build falló: rollback automático
      fs.writeFileSync(path.join(process.cwd(), proposal.targetFile), originalContent);
      proposal.status = "rolled_back";
      proposal.rollbackAt = getTimestamp();
      healStatus.proposalsRolledBack++;
      healStatus.proposalsApplied = Math.max(0, healStatus.proposalsApplied - 1);
      pendingProposals.delete(proposalId);
      appliedProposals.set(proposalId, proposal);

      return {
        ok: false,
        message: `Propuesta aplicada pero el build falló. Rollback automático. Error: ${err.message}`,
        rolledBack: true,
      };
    }

    // Éxito
    proposal.status = "applied";
    proposal.appliedAt = getTimestamp();
    healStatus.proposalsApplied++;
    healStatus.proposalsPending = Math.max(0, healStatus.proposalsPending - 1);
    pendingProposals.delete(proposalId);
    appliedProposals.set(proposalId, proposal);

    return {
      ok: true,
      message: `Mejora de lógica aplicada correctamente en '${proposal.targetFile}'.`,
      rolledBack: false,
    };
  } catch (err: any) {
    try {
      if (proposal.backupPath && fs.existsSync(proposal.backupPath)) {
        fs.writeFileSync(path.join(process.cwd(), proposal.targetFile), originalContent);
      }
    } catch {}
    proposal.status = "failed";
    return {
      ok: false,
      message: `Error aplicando mejora de lógica: ${err.message}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Rollback manual
// ---------------------------------------------------------------------------

export async function rollbackBusinessProposal(
  proposalId: string
): Promise<{
  ok: boolean;
  message: string;
}> {
  const proposal = appliedProposals.get(proposalId);
  if (!proposal) {
    return { ok: false, message: `Propuesta '${proposalId}' no encontrada o no fue aplicada.` };
  }

  if (proposal.status !== "applied") {
    return { ok: false, message: `La propuesta no está en estado aplicado (actual: ${proposal.status}).` };
  }

  if (!proposal.backupPath || !fs.existsSync(proposal.backupPath)) {
    return { ok: false, message: "No se encontró el archivo de backup para hacer rollback." };
  }

  try {
    // Hardening 2026-12-21: durante un rollback NUNCA se escribe proposedCode
    // en el objetivo (antes, si la lectura del backup fallaba, el archivo
    // quedaba parcheado con el código propuesto). Primero leer el backup y
    // restaurar de una sola vez.
    const originalContent = fs.readFileSync(proposal.backupPath, "utf8");
    fs.writeFileSync(path.join(process.cwd(), proposal.targetFile), originalContent);

    proposal.status = "rolled_back";
    proposal.rollbackAt = getTimestamp();
    healStatus.proposalsRolledBack++;
    healStatus.proposalsApplied = Math.max(0, healStatus.proposalsApplied - 1);
    appliedProposals.delete(proposalId);

    return { ok: true, message: `Rollback completado para '${proposal.targetFile}'.` };
  } catch (err: any) {
    return { ok: false, message: `Error en rollback: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// API de consulta
// ---------------------------------------------------------------------------

export function getStatus(): BusinessHealStatus {
  return { ...healStatus };
}

export function getPendingProposals(): BusinessHealProposal[] {
  return Array.from(pendingProposals.values());
}

export function getAppliedProposals(): BusinessHealProposal[] {
  return Array.from(appliedProposals.values());
}

export function getProposal(proposalId: string): BusinessHealProposal | undefined {
  return pendingProposals.get(proposalId) || appliedProposals.get(proposalId);
}

export function listBackups(): Array<{ name: string; path: string; createdAt: string }> {
  ensureDirs();
  const files = fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith(".bak"));
  return files.map((f) => {
    const fullPath = path.join(BACKUPS_DIR, f);
    const stat = fs.statSync(fullPath);
    return {
      name: f,
      path: fullPath,
      createdAt: stat.birthtime ? stat.birthtime.toISOString() : stat.mtime.toISOString(),
    };
  });
}

export function isEnabled(): boolean {
  return healStatus.enabled;
}

export function setEnabled(enabled: boolean): void {
  healStatus.enabled = enabled;
}
