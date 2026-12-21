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

export type HealPatchStatus = "pending" | "approved" | "denied" | "applied" | "failed" | "rolled_back";

export interface CodeIssue {
  id: string;
  file: string;
  line?: number;
  column?: number;
  severity: "error" | "warning" | "info";
  message: string;
  codeSnippet?: string;
  detectedBy: "typescript" | "eslint" | "llm" | "runtime";
}

export interface CodePatch {
  id: string;
  issueId: string;
  file: string;
  originalContent: string;
  proposedContent: string;
  diff: string;
  status: HealPatchStatus;
  createdAt: string;
  appliedAt?: string;
  rollbackAt?: string;
  backupPath?: string;
  llmReasoning: string;
  riskLevel: "low" | "medium" | "high";
  autoApply: boolean;
}

export interface CodeHealStatus {
  enabled: boolean;
  issuesFound: number;
  patchesPending: number;
  patchesApplied: number;
  patchesRolledBack: number;
  lastScan?: string;
}

// Archivos protegidos: nunca se modifican automáticamente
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
]);

const PATCHES_DIR = path.join(process.cwd(), "data", "codeheal-patches");
const BACKUPS_DIR = path.join(process.cwd(), "data", "codeheal-backups");

// Estado en memoria
let healStatus: CodeHealStatus = {
  enabled: true,
  issuesFound: 0,
  patchesPending: 0,
  patchesApplied: 0,
  patchesRolledBack: 0,
};

const pendingPatches = new Map<string, CodePatch>();
const appliedPatches = new Map<string, CodePatch>();

// ---------------------------------------------------------------------------
// Utilidades exportadas (para tests)
// ---------------------------------------------------------------------------

export function isProtectedFile(filePath: string): boolean {
  const basename = path.basename(filePath);
  if (PROTECTED_FILES.has(basename)) return true;

  // Si la ruta contiene /src/ o /components/ como directorio, no está protegida
  const normalized = filePath.split(path.sep).filter(Boolean);
  const hasSrcOrComponents = normalized.some(
    (part) => part === "src" || part === "components"
  );
  if (hasSrcOrComponents) return false;

  return true;
}

export function generateUnifiedDiff(
  file: string,
  original: string,
  proposed: string
): string {
  const origLines = original.split("\n");
  const propLines = proposed.split("\n");
  const diff: string[] = [];

  diff.push(`--- a/${file}`);
  diff.push(`+++ b/${file}`);
  diff.push(`@@ -1,${origLines.length} +1,${propLines.length} @@`);

  const maxLen = Math.max(origLines.length, propLines.length);
  for (let i = 0; i < maxLen; i++) {
    const orig = origLines[i];
    const prop = propLines[i];
    if (orig === prop) continue;
    if (orig === undefined) {
      diff.push(`+${prop}`);
    } else if (prop === undefined) {
      diff.push(`-${orig}`);
    } else {
      diff.push(`-${orig}`);
      diff.push(`+${prop}`);
    }
  }

  return diff.join("\n");
}

export function parseLLMDiagnosis(
  content: string,
  _toolCalls: Array<{ id: string; name: string; args: Record<string, any> }>
): { reasoning: string; proposedFix: string; confidence: number } {
  const reasoningMatch = content.match(/DIAGNOSTICO:\s*([\s\S]*?)(?=CORRECCION:|$)/i);
  const fixMatch = content.match(/CORRECCION:\s*([\s\S]*?)(?=CONFIANZA:|$)/i);
  const confMatch = content.match(/CONFIANZA:\s*(\d+)/i);

  const reasoning = reasoningMatch ? reasoningMatch[1].trim() : "Sin diagnóstico.";
  const proposedFix = fixMatch ? fixMatch[1].trim() : "";
  const confidence = confMatch ? parseInt(confMatch[1], 10) : 0;

  return { reasoning, proposedFix, confidence };
}

export function addLineNumbers(content: string): string {
  const lines = content.split("\n");
  return lines
    .map((line, i) => `${String(i + 1).padStart(4, "0")}: ${line}`)
    .join("\n");
}

// ---------------------------------------------------------------------------
// Utilidades internas
// ---------------------------------------------------------------------------

function ensureDirs(): void {
  if (!fs.existsSync(PATCHES_DIR)) {
    fs.mkdirSync(PATCHES_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

function getTimestamp(): string {
  return new Date().toISOString();
}

function getTsFiles(dir: string): string[] {
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getTsFiles(fullPath));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      results.push(fullPath);
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Detección de problemas (TypeScript + heurísticas)
// ---------------------------------------------------------------------------

export async function scanCodebase(): Promise<CodeIssue[]> {
  const issues: CodeIssue[] = [];

  // 1. Ejecutar tsc --noEmit para detectar errores de tipo
  try {
    execSync("npx tsc --noEmit", {
      cwd: process.cwd(),
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 60_000,
      encoding: "utf8",
    });
  } catch (err: any) {
    const stderr = err.stderr ? err.stderr.toString() : "";
    const stdout = err.stdout ? err.stdout.toString() : "";
    const output = stdout + stderr;

    // Parsear errores de TypeScript: file.ts(line,col): error TSxxxx: message
    const tsErrorRegex = /([^\s]+)\.ts\((\d+),(\d+)\): error TS(\d+): (.+)/g;
    let match;
    while ((match = tsErrorRegex.exec(output)) !== null) {
      const [, file, line, col, code, message] = match;
      issues.push({
        id: `ts-${code}-${file}-${line}`,
        file: `${file}.ts`,
        line: parseInt(line, 10),
        column: parseInt(col, 10),
        severity: "error",
        message: `[TS${code}] ${message}`,
        detectedBy: "typescript",
      });
    }

    // Si no se pudo parsear con regex, crear un issue genérico
    if (issues.length === 0 && output.trim()) {
      const lines = output.trim().split("\n").slice(0, 5);
      lines.forEach((line, idx) => {
        if (line.includes("error")) {
          issues.push({
            id: `ts-generic-${idx}`,
            file: "unknown",
            severity: "error",
            message: line.trim(),
            detectedBy: "typescript",
          });
        }
      });
    }
  }

  // 2. Heurísticas: buscar imports de archivos que no existen
  const srcDir = path.join(process.cwd(), "src");
  const tsFiles = getTsFiles(srcDir);
  for (const file of tsFiles) {
    const content = fs.readFileSync(file, "utf8");
    const importMatches = content.matchAll(/from\s+["']([^"']+)["']/g);
    for (const m of importMatches) {
      const importPath = m[1];
      if (importPath.startsWith(".") || importPath.startsWith("/")) {
        const resolved = path.resolve(path.dirname(file), importPath);
        const resolvedWithExt = resolved.endsWith(".ts") ? resolved : resolved + ".ts";
        if (!fs.existsSync(resolvedWithExt) && !fs.existsSync(resolved)) {
          issues.push({
            id: `broken-import-${path.basename(file)}-${importPath}`,
            file,
            severity: "error",
            message: `Import roto: '${importPath}' no existe en '${resolvedWithExt}'`,
            detectedBy: "llm",
          });
        }
      }
    }
  }

  healStatus.issuesFound = issues.length;
  healStatus.lastScan = getTimestamp();
  return issues;
}

// ---------------------------------------------------------------------------
// Diagnóstico con LLM y generación de parche
// ---------------------------------------------------------------------------

async function diagnoseWithLLM(
  issue: CodeIssue,
  fileContent: string
): Promise<{ reasoning: string; proposedFix: string; confidence: number }> {
  const llmStatus = getLlmStatus();

  if (!llmStatus.configured) {
    return {
      reasoning: "No hay proveedor LLM configurado para diagnóstico de código.",
      proposedFix: "",
      confidence: 0,
    };
  }

  const prompt = `Eres Aglaia, un experto en reparación de código TypeScript/Node.js. Analiza el siguiente error y propón una corrección concreta.

ARCHIVO: ${issue.file}
LÍNEA: ${issue.line ?? "desconocida"}
COLUMNA: ${issue.column ?? "desconocida"}
SEVERIDAD: ${issue.severity}
MENSAJE DE ERROR: ${issue.message}
DETECTADO POR: ${issue.detectedBy}

CODIGO ACTUAL (con líneas numeradas):
${addLineNumbers(fileContent)}

CONTEXTO DEL SISTEMA:
- Este es un proyecto Node.js/TypeScript con Express, Vite, React.
- El archivo forma parte del backend de Aglaia.
- No modifiques imports de paquetes de npm que no estén instalados.
- No cambies la lógica de negocio, solo corrige el error reportado.
- Usa solo sintaxis TypeScript válida para Node 20+.

Responde EXCLUSIVAMENTE en este formato:

DIAGNOSTICO: <explicación breve de 1-2 oraciones de qué causa el error>
CORRECCION: <código completo del archivo corregido, sin comentarios de markdown>
CONFIANZA: <número del 0 al 100>

Requisitos para la corrección:
- Debe ser el contenido COMPLETO del archivo, no solo el fragmento cambiado.
- Mantén todos los imports existentes excepto los que estén rotos.
- No introduzcas nuevas dependencias.
- Si no estás seguro de cómo arreglarlo, pon CONFIANZA: 0 y CORRECCION: vacía.`;

  const messages: OpenAIMessage[] = [
    { role: "system", content: prompt },
    { role: "user", content: `Corrige el error en ${issue.file}.` },
  ];

  try {
    if (llmStatus.provider === "gemini") {
      // Fase 3: Gemini real via REST (key por header, no en la URL).
      const { text } = await callLlmText({
        systemPrompt: prompt,
        userPrompt: `Corrige el error en ${issue.file}.`,
        temperature: 0.2,
      });
      return parseLLMDiagnosis(text, []);
    }

    const result = await callOpenAICompatibleChat({
      messages,
      temperature: 0.2,
    });

    return parseLLMDiagnosis(result.content, []);
  } catch (err: any) {
    return {
      reasoning: `Error consultando LLM: ${err.message}`,
      proposedFix: "",
      confidence: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// Creación de parche
// ---------------------------------------------------------------------------

export async function createPatch(
  issueId: string,
  chatId?: number
): Promise<{
  patch: CodePatch | null;
  error?: string;
  requiresConfirmation: boolean;
}> {
  const issues = await scanCodebase();
  const issue = issues.find((i) => i.id === issueId);
  if (!issue) {
    return { patch: null, error: `Issue '${issueId}' no encontrado.`, requiresConfirmation: false };
  }

  if (isProtectedFile(issue.file)) {
    return {
      patch: null,
      error: `El archivo '${issue.file}' está protegido y no puede ser modificado automáticamente.`,
      requiresConfirmation: false,
    };
  }

  const filePath = path.join(process.cwd(), issue.file);
  if (!fs.existsSync(filePath)) {
    return { patch: null, error: `El archivo '${issue.file}' no existe.`, requiresConfirmation: false };
  }

  const originalContent = fs.readFileSync(filePath, "utf8");

  const { reasoning, proposedFix, confidence } = await diagnoseWithLLM(issue, originalContent);

  if (!proposedFix || confidence < 50) {
    return {
      patch: null,
      error: `El LLM no generó una corrección confiable (confianza: ${confidence}%). Razonamiento: ${reasoning}`,
      requiresConfirmation: false,
    };
  }

  const diff = generateUnifiedDiff(issue.file, originalContent, proposedFix);
  const patchId = `patch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const patch: CodePatch = {
    id: patchId,
    issueId,
    file: issue.file,
    originalContent,
    proposedContent: proposedFix,
    diff,
    status: "pending",
    createdAt: getTimestamp(),
    llmReasoning: reasoning,
    riskLevel: issue.severity === "error" ? "high" : "medium",
    autoApply: false,
  };

  ensureDirs();
  pendingPatches.set(patchId, patch);
  healStatus.patchesPending = pendingPatches.size;

  if (chatId) {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token) {
      const approved = await sendTelegramConfirmation(
        token,
        chatId,
        `Auto-heal de código: ${path.basename(issue.file)}`,
        `Se detectó un error en '${issue.file}': ${issue.message}\n\nRazonamiento del LLM: ${reasoning}\n\n¿Aplicar este parche?`
      );
      if (approved) {
        patch.status = "approved";
        return { patch, requiresConfirmation: false };
      } else {
        patch.status = "denied";
        return { patch, requiresConfirmation: false };
      }
    }
  }

  return { patch, requiresConfirmation: true };
}

// ---------------------------------------------------------------------------
// Aplicación de parche con verificación
// ---------------------------------------------------------------------------

export async function applyPatch(
  patchId: string,
  chatId?: number
): Promise<{
  ok: boolean;
  message: string;
  rolledBack?: boolean;
}> {
  const patch = pendingPatches.get(patchId) || appliedPatches.get(patchId);
  if (!patch) {
    return { ok: false, message: `Parche '${patchId}' no encontrado.` };
  }

  if (patch.status === "applied") {
    return { ok: true, message: "El parche ya fue aplicado previamente." };
  }
  if (patch.status === "denied") {
    return { ok: false, message: "El parche fue denegado." };
  }

  if (!patch.autoApply && !chatId) {
    return {
      ok: false,
      message: "Este parche requiere confirmación de Telegram. Proporcione chatId.",
    };
  }

  if (chatId && patch.status === "pending") {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const autoApprove = process.env.AGLAIA_HEALERS_AUTOAPPROVE === "1";
    if (!token && !autoApprove) {
      // Hardening 2026-12-21 (fail-closed): antes, sin token de Telegram la
      // confirmación se saltaba y el parche del LLM se aplicaba solo con un
      // chatId cualquiera del body. Ahora se exige confirmación real vía
      // Telegram O un opt-in explícito de despliegue.
      return {
        ok: false,
        message:
          "Confirmación imposible: TELEGRAM_BOT_TOKEN no está configurado y AGLAIA_HEALERS_AUTOAPPROVE no está activo. " +
          "El parche NO se aplica (fail-closed). Configura Telegram o define AGLAIA_HEALERS_AUTOAPPROVE=1 para aprobar sin confirmación.",
      };
    }
    if (token) {
      const approved = await sendTelegramConfirmation(
        token,
        chatId,
        `Aplicar parche: ${path.basename(patch.file)}`,
        patch.llmReasoning
      );
      if (!approved) {
        patch.status = "denied";
        return { ok: false, message: "Parche denegado por el usuario vía Telegram." };
      }
    }
  }

  patch.status = "approved";

  ensureDirs();
  const backupName = `${path.basename(patch.file)}.${Date.now()}.bak`;
  const backupPath = path.join(BACKUPS_DIR, backupName);
  fs.writeFileSync(backupPath, patch.originalContent);
  patch.backupPath = backupPath;

  try {
    fs.writeFileSync(path.join(process.cwd(), patch.file), patch.proposedContent);

    try {
      execSync("npx tsc --noEmit", {
        cwd: process.cwd(),
        stdio: ["pipe", "pipe", "pipe"],
        timeout: 60_000,
        encoding: "utf8",
      });
    } catch (err: any) {
      fs.writeFileSync(path.join(process.cwd(), patch.file), patch.originalContent);
      patch.status = "rolled_back";
      patch.rollbackAt = getTimestamp();
      healStatus.patchesRolledBack++;
      healStatus.patchesApplied = Math.max(0, healStatus.patchesApplied - 1);
      pendingPatches.delete(patchId);
      appliedPatches.set(patchId, patch);

      return {
        ok: false,
        message: `Parche aplicado pero el build falló. Se realizó rollback automático. Error: ${err.message}`,
        rolledBack: true,
      };
    }

    patch.status = "applied";
    patch.appliedAt = getTimestamp();
    healStatus.patchesApplied++;
    healStatus.patchesPending = Math.max(0, healStatus.patchesPending - 1);
    pendingPatches.delete(patchId);
    appliedPatches.set(patchId, patch);

    return {
      ok: true,
      message: `Parche aplicado correctamente en '${patch.file}'.`,
      rolledBack: false,
    };
  } catch (err: any) {
    try {
      if (patch.backupPath && fs.existsSync(patch.backupPath)) {
        fs.writeFileSync(path.join(process.cwd(), patch.file), patch.originalContent);
      }
    } catch {}
    patch.status = "failed";
    return {
      ok: false,
      message: `Error aplicando parche: ${err.message}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Rollback manual
// ---------------------------------------------------------------------------

export async function rollbackPatch(patchId: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const patch = appliedPatches.get(patchId);
  if (!patch) {
    return { ok: false, message: `Parche '${patchId}' no encontrado o no fue aplicado.` };
  }

  if (patch.status !== "applied") {
    return { ok: false, message: `El parche no está en estado aplicado (actual: ${patch.status}).` };
  }

  if (!patch.backupPath || !fs.existsSync(patch.backupPath)) {
    return { ok: false, message: "No se encontró el archivo de backup para hacer rollback." };
  }

  try {
    fs.writeFileSync(path.join(process.cwd(), patch.file), patch.originalContent);
    patch.status = "rolled_back";
    patch.rollbackAt = getTimestamp();
    healStatus.patchesRolledBack++;
    healStatus.patchesApplied = Math.max(0, healStatus.patchesApplied - 1);
    appliedPatches.delete(patchId);

    return { ok: true, message: `Rollback completado para '${patch.file}'.` };
  } catch (err: any) {
    return { ok: false, message: `Error en rollback: ${err.message}` };
  }
}

// ---------------------------------------------------------------------------
// API de consulta
// ---------------------------------------------------------------------------

export function getStatus(): CodeHealStatus {
  return { ...healStatus };
}

export function getPendingPatches(): CodePatch[] {
  return Array.from(pendingPatches.values());
}

export function getAppliedPatches(): CodePatch[] {
  return Array.from(appliedPatches.values());
}

export function getPatch(patchId: string): CodePatch | undefined {
  return pendingPatches.get(patchId) || appliedPatches.get(patchId);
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
