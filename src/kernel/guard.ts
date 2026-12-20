/**
 * Kernel Guard — punto único de entrada para la ejecución de herramientas en la web.
 *
 * Port del AGLAIA OS Tauri (jun-2026): jerarquía original
 *   Planner → Policy Engine → Orb Router → Runtime → Permission Engine → Tools
 * adaptada al backend Express:
 *   toolCall → Policy(classify+evaluate) → Permission(Trust v5D) → [Redaction] → handler
 *
 * Toda decisión queda registrada en el Audit Ledger (hash-chain) y en agent_logs (SQLite),
 * y el estado del orbe se actualiza vía OrbRouter para /api/kernel/status.
 */
import { globalEventBus } from "./event-bus";
import { globalPolicyEngine, strongestSensitivity, type SensitivityLevel } from "./policy-engine";
import { globalRedactionEngine, SecretDetector } from "./redaction-engine";
import { globalOrbRouter, type OrbVisualState } from "./orb-router";
import {
  globalToolRegistryV2,
  type ToolManifestV2,
  type Capability,
  type RiskLevel,
} from "./tool-registry.v2";
import { globalPermissionEngine, type PermissionVerdict } from "./permission-engine";
import { globalTrustEngine } from "./trust-engine";
import { globalAuditLedger } from "./audit-ledger";
import { globalCapabilityGraph } from "./capability-graph";
import { dbService } from "../db";

export interface WebToolDef {
  id: string;
  name: string;
  description: string;
  agentOwner?: ToolManifestV2["agentOwner"];
  runtime?: ToolManifestV2["runtime"];
  capabilities: Capability[];
  maxSensitivity: SensitivityLevel;
  risk: RiskLevel;
  needsInternet?: boolean;
  requiresApproval?: boolean;
}

export interface GuardOptions {
  /** La herramienta atraviesa la frontera de red (búsqueda web, APIs externas)? */
  needsInternet?: boolean;
  /** Canal de confirmación humana (Telegram). Si falta, REQUIRES_* se auto-aprueba con log explícito. */
  confirm?: () => Promise<boolean>;
  /** Origen de la llamada (chat_tool | task_queue | openai_loop) para el audit trail. */
  source?: string;
  /**
   * Auto-aprobar REQUIRES_* en herramientas de riesgo ALTO sin canal de confirmación.
   * Default: env AGLAIA_AUTOAPPROVE_HIGH_RISK=1. Hardening 2026-12-20: sin esto,
   * cualquier cliente autenticado (o cualquiera en modo local abierto) podía
   * ejecutar runLocalCommand/desktop.terminal.execute sin consentimiento humano.
   */
  autoApproveHighRisk?: boolean;
}

export interface GateResult {
  allowed: boolean;
  verdict: PermissionVerdict | "POLICY_BLOCKED" | "TOOL_UNKNOWN";
  reason: string;
  sensitivity: SensitivityLevel;
  trustScore: number | null;
  orbVisual: OrbVisualState;
  redactionsApplied: number;
  correlationId: string;
}

/** Registra los manifiestos de las herramientas web en el Tool Registry v2 y el Capability Graph. */
export function registerWebTools(defs: WebToolDef[]): void {
  for (const d of defs) {
    globalToolRegistryV2.register({
      id: d.id,
      name: d.name,
      description: d.description,
      agentOwner: d.agentOwner ?? "System",
      runtime: d.runtime ?? "graphite",
      capabilities: d.capabilities,
      permissions: d.capabilities,
      maxSensitivity: d.maxSensitivity,
      requiresApproval: d.requiresApproval ?? false,
      supportsRedaction: true,
      risk: d.risk,
      inputSchema: {},
      outputSchema: {},
      handler: async () => ({}),
    });
    // Nodo en el Capability Graph para que el Mission Compiler pueda compilar goals.
    if (!globalCapabilityGraph.getNode(d.id)) {
      globalCapabilityGraph.addNode({
        toolId: d.id,
        name: d.name,
        description: d.description,
        agentOwner: String(d.agentOwner ?? "System"),
        runtime: d.runtime ?? "graphite",
        requires: d.needsInternet ? [{ kind: "network", level: "internet" }] : [],
        provides: [...d.capabilities],
        dependedBy: new Set(),
        averageTimeMs: d.risk === "high" ? 4000 : 300,
        failureRate: 0.02,
        isDestructive: d.risk === "high",
        canRollback: d.capabilities.includes("write"),
      });
    }
  }
  globalEventBus.emit("capability.discovered", { count: defs.length }, "KernelGuard");
}

/**
 * Evalúa y autoriza (o bloquea) una llamada a herramienta.
 * NO ejecuta: devuelve la decisión; el caller ejecuta y luego llama a kernelRecordOutcome.
 */
export async function guardToolCall(
  toolId: string,
  params: Record<string, unknown>,
  opts: GuardOptions = {}
): Promise<GateResult> {
  const correlationId = `gate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const source = opts.source ?? "unknown";
  const tool = globalToolRegistryV2.get(toolId);

  if (!tool) {
    return {
      allowed: false,
      verdict: "TOOL_UNKNOWN",
      reason: `Herramienta '${toolId}' no registrada en el Tool Registry del kernel.`,
      sensitivity: "PUBLIC",
      trustScore: null,
      orbVisual: globalOrbRouter.error(`Herramienta desconocida: ${toolId}`),
      redactionsApplied: 0,
      correlationId,
    };
  }

  // ─── 1. Clasificación de sensibilidad del contenido de los argumentos ───
  const argsText = JSON.stringify(params ?? {});
  const classification = globalPolicyEngine.classify(argsText);
  // Hardening 2026-12-20: el caller puede declarar `sensitivity`, pero NUNCA
  // puede bajar la clasificación real. Se toma siempre el nivel más fuerte
  // entre lo declarado y lo detectado en los args.
  const declared = typeof params?.sensitivity === "string" ? (params.sensitivity as SensitivityLevel) : undefined;
  const requested = strongestSensitivity(declared, classification.level);
  const needsInternet = opts.needsInternet ?? false;

  // ─── 2. Policy Engine: hard gate por sensibilidad vs capacidad de la herramienta ───
  const policyDecision = globalPolicyEngine.evaluate(requested, tool.maxSensitivity, tool.risk, needsInternet);

  if (!policyDecision.allowed) {
    globalOrbRouter.seal(policyDecision.reason);
    await globalAuditLedger.append("KERNEL_POLICY_BLOCKED", {
      toolId, source, requested, toolMax: tool.maxSensitivity,
      signals: classification.detectedSignals, correlationId,
    });
    await dbService.addAgentLog(
      "error",
      `🛡️ [KERNEL] Policy bloqueó '${toolId}' (${source}): ${policyDecision.reason}`,
      { toolName: toolId, status: "blocked", context: needsInternet ? "remote" : "local", source: "kernel_guard" }
    );
    return {
      allowed: false,
      verdict: "POLICY_BLOCKED",
      reason: policyDecision.reason,
      sensitivity: requested,
      trustScore: null,
      orbVisual: globalOrbRouter.getCurrentState().visual,
      redactionsApplied: 0,
      correlationId,
    };
  }

  // ─── 3. Permission Engine (delega en Trust Engine de 5 dimensiones) ───
  const evaluation = globalPermissionEngine.evaluateV2(
    {
      id: tool.id,
      name: tool.name,
      agentOwner: String(tool.agentOwner),
      description: tool.description,
      risk: tool.risk,
      capabilities: tool.capabilities as string[],
      permissions: tool.permissions,
      maxSensitivity: tool.maxSensitivity,
      requiresApproval: tool.requiresApproval,
    },
    params ?? {}
  );

  let allowed = evaluation.verdict === "GRANTED";

  const autoApproveHighRisk = opts.autoApproveHighRisk ?? (process.env.AGLAIA_AUTOAPPROVE_HIGH_RISK === "1");

  if (
    evaluation.verdict === "REQUIRES_CONSENT" ||
    evaluation.verdict === "REQUIRES_SPECIAL_CLEARANCE"
  ) {
    if (opts.confirm) {
      allowed = await opts.confirm();
      globalTrustEngine.recordUserOverride(toolId, allowed);
      await globalAuditLedger.append(allowed ? "KERNEL_CONSENT_GRANTED" : "KERNEL_CONSENT_DENIED", {
        toolId, source, trustScore: evaluation.trustDecision?.trustScore ?? null, correlationId,
      });
    } else if (tool.risk === "high" && !autoApproveHighRisk) {
      // Hardening 2026-12-20: herramientas de riesgo ALTO (terminal, fs.write,
      // compactDatabase) ya NO se auto-aprueban silenciosamente sin canal de
n      // confirmación. Fallan cerradas con motivo explícito.
      allowed = false;
      evaluation.reason =
        `Riesgo ALTO requiere consentimiento explícito. ` +
        `Activa un canal de confirmación (Telegram chatId) o AGLAIA_AUTOAPPROVE_HIGH_RISK=1. ` +
        `Motivo original: ${evaluation.reason}`;
      await globalAuditLedger.append("KERNEL_CONSENT_REQUIRED", {
        toolId, source, trustScore: evaluation.trustDecision?.trustScore ?? null, correlationId,
      });
    } else {
      // Sin canal de confirmación (sesión local sin Telegram): auto-aprueba dejando rastro explícito.
      allowed = true;
      await globalAuditLedger.append("KERNEL_CONSENT_AUTOPROVED", {
        toolId, source,
        trustScore: evaluation.trustDecision?.trustScore ?? null,
        note: "REQUIRES_* sin canal de confirmación: aprobado en sesión local con registro.",
        correlationId,
      });
    }
  }

  if (!allowed) {
    globalOrbRouter.seal(evaluation.reason);
    await globalAuditLedger.append(evaluation.verdict === "FORBIDDEN" ? "KERNEL_FORBIDDEN" : "KERNEL_CONSENT_DENIED", {
      toolId, source, verdict: evaluation.verdict, correlationId,
    });
    await dbService.addAgentLog(
      "error",
      `🚫 [KERNEL] '${toolId}' denegada (${evaluation.verdict}): ${evaluation.reason}`,
      { toolName: toolId, status: "blocked", context: "local", source: "kernel_guard" }
    );
    return {
      allowed: false,
      verdict: evaluation.verdict,
      reason: evaluation.reason,
      sensitivity: requested,
      trustScore: evaluation.trustDecision?.trustScore ?? null,
      orbVisual: globalOrbRouter.getCurrentState().visual,
      redactionsApplied: 0,
      correlationId,
    };
  }

  // ─── 4. Redacción de secretos si cruza la frontera o la política lo exige ───
  let redactionsApplied = 0;
  if ((policyDecision.redactionRequired || needsInternet) && params && typeof params === "object") {
    const detector = new SecretDetector();
    const redacted: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === "string") {
        const step = detector.redact(v);
        redactionsApplied += step.redactions;
        redacted[k] = step.output;
      } else {
        redacted[k] = v;
      }
    }
    // Reescribe el objeto in-place: el caller ejecuta con los args ya sanitizados.
    for (const k of Object.keys(params)) delete params[k];
    Object.assign(params, redacted);
    if (redactionsApplied > 0) {
      await globalAuditLedger.append("KERNEL_REDACTION_APPLIED", {
        toolId, source, redactionsApplied, correlationId,
      });
    }
  }

  await globalAuditLedger.append("KERNEL_ALLOWED", {
    toolId, source,
    verdict: evaluation.verdict,
    trustScore: evaluation.trustDecision?.trustScore ?? null,
    sensitivity: requested,
    signals: classification.detectedSignals,
    correlationId,
  });
  await dbService.addAgentLog(
    "planner",
    `🛡️ [KERNEL] '${toolId}' autorizada (${evaluation.verdict}${evaluation.trustDecision ? `, trust ${evaluation.trustDecision.trustScore}/100` : ""}) para ${source}.`,
    { toolName: toolId, status: "success", context: needsInternet ? "remote" : "local", source: "kernel_guard" }
  );

  return {
    allowed: true,
    verdict: evaluation.verdict,
    reason: evaluation.reason,
    sensitivity: requested,
    trustScore: evaluation.trustDecision?.trustScore ?? null,
    orbVisual: globalOrbRouter.route({
      nodeId: correlationId,
      stepLabel: tool.name,
      mode: needsInternet ? "GOLD" : "GRAPHITE",
      reason: evaluation.reason,
      sensitivity: requested,
    }),
    redactionsApplied,
    correlationId,
  };
}

/** El caller la invoca después de ejecutar: alimenta la reputación del Trust Engine y el orbe. */
export async function kernelRecordOutcome(toolId: string, ok: boolean, durationMs: number): Promise<void> {
  if (ok) globalTrustEngine.recordToolSuccess(toolId, durationMs);
  else globalTrustEngine.recordToolFailure(toolId, durationMs);
  if (ok) globalOrbRouter.complete();
  else globalOrbRouter.error(`Fallo en ${toolId} (${durationMs}ms)`);
  await globalAuditLedger.append(ok ? "KERNEL_TOOL_SUCCESS" : "KERNEL_TOOL_FAILURE", { toolId, durationMs });
}

/** Aplica solo el SecretDetector a un texto (para el historial que sale hacia el LLM). */
export function redactSecretsText(text: string): { output: string; redactions: number } {
  const step = new SecretDetector().redact(text);
  return { output: step.output, redactions: step.redactions };
}

/** Sanitización completa (paths + nombres + secretos + código) para llamadas con búsqueda web. */
export function redactFullPipeline(text: string): { output: string; redactions: number } {
  const report = globalRedactionEngine.sanitize(text);
  return { output: report.sanitized, redactions: report.totalRedactions };
}

/** Snapshot para /api/kernel/status. */
export async function kernelStatus() {
  const chain = globalAuditLedger.getChain();
  return {
    orb: globalOrbRouter.getCurrentState(),
    orbHistory: globalOrbRouter.getNodeHistory().slice(-10),
    inventory: globalToolRegistryV2.exportInventory(),
    audit: {
      blocks: chain.length,
      latestHash: globalAuditLedger.getLatestHashShort(),
      recent: chain.slice(-10).map((b) => ({
        index: b.index,
        eventType: b.eventType,
        timestamp: b.timestamp,
        hash: b.hash.slice(0, 12) + "…",
      })),
      verify: await globalAuditLedger.verifyChain(),
    },
    bus: globalEventBus.getHistory().slice(0, 12).map((e) => ({
      type: e.type, source: e.source, timestamp: e.timestamp,
    })),
  };
}
