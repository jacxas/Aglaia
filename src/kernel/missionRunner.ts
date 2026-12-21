/**
 * Mission Runner — ejecución de misiones del kernel (port de la jerarquía
 * AGLAIA OS: MissionCompiler → Runtime → ExecutionEngine → PermissionEngine → Tools).
 *
 * Dos entradas:
 *   1. executeMission:      goal → globalMissionCompiler.compile() → manifiesto validado.
 *   2. executePlannedMission: pasos EXPLÍCITOS (p. ej. planificados por el LLM real
 *      vía /api/kernel/plan) → se ejecutan tal cual, siempre bajo el guard.
 *
 * Flujo por paso (idéntico en ambos):
 *   guardToolCall (Policy → Trust/Permission → Redaction)
 *   → dispatch (handler real de la web) → kernelRecordOutcome (Trust aprende)
 *   → Audit Ledger: MISSION_STARTED / MISSION_STEP_* / MISSION_COMPLETED|HALTED|FAILED
 *
 * Política de parada: un veto del Covenant (POLICY_BLOCKED/FORBIDDEN) detiene la misión
 * ("halted"); un fallo de handler la detiene ("failed"); todos OK → "completed".
 */
import { globalMissionCompiler } from "./mission-compiler";
import { guardToolCall, kernelRecordOutcome, type GateResult } from "./guard";
import { globalToolRegistryV2 } from "./tool-registry.v2";
import { globalAuditLedger } from "./audit-ledger";
import { dbService } from "../db";

export type MissionStepStatus = "PENDING" | "OK" | "FAILED" | "BLOCKED" | "UNAVAILABLE";
export type MissionStatus = "completed" | "halted" | "failed";

export interface MissionRunStep {
  stepNumber: number;
  toolId: string;
  toolName: string;
  status: MissionStepStatus;
  observation?: unknown;
  error?: string;
  trustScore?: number | null;
  gateVerdict?: GateResult["verdict"];
  durationMs?: number;
  rollbackAvailable?: boolean;
  isDestructive?: boolean;
}

export interface MissionRunResult {
  missionId: string;
  goal: string;
  status: MissionStatus;
  steps: MissionRunStep[];
  pendingSteps: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  summary: string;
}

/** Firma del dispatcher real (en server.ts es executeWebTool; en tests, un mock). */
export type ToolDispatcher = (
  toolName: string,
  args: Record<string, unknown>
) => Promise<unknown>;

export interface ExecuteMissionOptions {
  goal: string;
  /** Parámetros por herramienta: { toolId: { ...args } } — se fusionan sobre los del manifiesto. */
  paramsByTool?: Record<string, Record<string, unknown>>;
  source?: string;
  dispatch: ToolDispatcher;
}

/** Paso explícito para executePlannedMission (salida del planner LLM real o del usuario). */
export interface PlannedStepInput {
  toolId: string;
  params?: Record<string, unknown>;
}

export interface ExecutePlannedOptions {
  steps: PlannedStepInput[];
  /** Etiqueta de la intención para el ledger (el goal original del que salió el plan). */
  goal?: string;
  /** Quién planificó: "llm" | "manual". Afecta el missionId y el bloque de auditoría. */
  plannedBy?: string;
  source?: string;
  dispatch: ToolDispatcher;
}

/** Manifiesto mínimo que comparten ambas entradas para el bucle de ejecución. */
interface MissionLike {
  missionId: string;
  totalSteps: number;
  steps: Array<{
    stepNumber: number;
    toolId: string;
    toolName: string;
    params: Record<string, unknown>;
    rollbackAvailable?: boolean;
    isDestructive?: boolean;
  }>;
}

async function runMission(
  mission: MissionLike,
  goalLabel: string,
  opts: { dispatch: ToolDispatcher; source: string; extraMergedParams?: Record<string, Record<string, unknown>> }
): Promise<MissionRunResult> {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const source = opts.source;

  await globalAuditLedger.append("MISSION_STARTED", {
    missionId: mission.missionId, goal: goalLabel, steps: mission.totalSteps, source,
  });
  await dbService.addAgentLog("planner", `🎖️ [MISSION] '${mission.missionId}' iniciada (${mission.totalSteps} paso/s). Ejecución bajo el Covenant.`, {
    toolName: "MissionRunner", status: "success", source: "mission_runner",
  });

  const runSteps: MissionRunStep[] = mission.steps.map((s) => ({
    stepNumber: s.stepNumber,
    toolId: s.toolId,
    toolName: s.toolName,
    status: "PENDING",
    rollbackAvailable: s.rollbackAvailable,
    isDestructive: s.isDestructive,
  }));

  let status: MissionStatus = "completed";
  let summary = `Misión completada: ${mission.totalSteps} paso/s ejecutado/s.`;

  for (let i = 0; i < mission.steps.length; i++) {
    const step = mission.steps[i];
    const runStep = runSteps[i];
    const params: Record<string, unknown> = {
      ...step.params,
      ...(opts.extraMergedParams?.[step.toolId] ?? {}),
    };

    // Tool sin handler en la web (nodo de la era Tauri sin manifest, o toolId inventado).
    if (!globalToolRegistryV2.get(step.toolId)) {
      runStep.status = "UNAVAILABLE";
      runStep.error = `La herramienta '${step.toolId}' del manifiesto no tiene handler web registrado.`;
      status = "halted";
      summary = `Misión detenida en el paso ${i + 1}: ${runStep.error}`;
      await globalAuditLedger.append("MISSION_STEP_UNAVAILABLE", {
        missionId: mission.missionId, toolId: step.toolId, source,
      });
      break;
    }

    // ─── Kernel Guard: Policy → Trust/Permission → Redaction ───
    const gate = await guardToolCall(step.toolId, params, { source });
    runStep.gateVerdict = gate.verdict;
    runStep.trustScore = gate.trustScore;
    if (!gate.allowed) {
      runStep.status = "BLOCKED";
      runStep.error = gate.reason;
      status = "halted";
      summary = `Misión detenida por el Covenant en el paso ${i + 1} ('${step.toolId}'): ${gate.reason}`;
      await globalAuditLedger.append("MISSION_STEP_BLOCKED", {
        missionId: mission.missionId, toolId: step.toolId,
        verdict: gate.verdict, reason: gate.reason, source,
      });
      await dbService.addAgentLog("error", `🎖️ [MISSION] Paso ${i + 1}/${mission.totalSteps} ('${step.toolId}') bloqueado: ${gate.reason}`, {
        toolName: step.toolId, status: "blocked", source: "mission_runner",
      });
      break;
    }

    // ─── Ejecutar el handler real ───
    const stepStartedAt = Date.now();
    let result: unknown;
    try {
      result = await opts.dispatch(step.toolId, params);
    } catch (err: any) {
      // Fallo REAL del handler: el paso no se ejecutó.
      const durationMs = Math.max(1, Date.now() - stepStartedAt);
      runStep.status = "FAILED";
      runStep.error = err?.message || "Error desconocido del handler.";
      runStep.durationMs = durationMs;
      try {
        await kernelRecordOutcome(step.toolId, false, durationMs);
        await globalAuditLedger.append("MISSION_STEP_FAILED", {
          missionId: mission.missionId, toolId: step.toolId, error: runStep.error, source,
        });
        await dbService.addAgentLog("error", `🎖️ [MISSION] Paso ${i + 1}/${mission.totalSteps} lanzó excepción (${durationMs}ms): ${runStep.error}`, {
          toolName: step.toolId, durationMs, status: "error", source: "mission_runner",
        });
      } catch (bkErr: any) {
        console.error("🎖️ [MISSION] bookkeeping falló (el fallo del paso es real):", bkErr?.message);
      }
      status = "failed";
      summary = `Misión fallida en el paso ${i + 1} ('${step.toolId}'): ${runStep.error}`;
      break;
    }

    const durationMs = Math.max(1, Date.now() - stepStartedAt);
    const hasError = Boolean(result && typeof result === "object" && "error" in (result as any));

    runStep.status = hasError ? "FAILED" : "OK";
    runStep.observation = result;
    runStep.durationMs = durationMs;

    // Hardening (Sourcery 2026-12-21): el bookkeeping (Trust/audit/logs) corre
    // SEPARADO del veredicto del paso — si falla la contabilidad, el paso sigue
    // siendo lo que el handler determinó (no se reporta éxito como fallo).
    try {
      await kernelRecordOutcome(step.toolId, !hasError, durationMs);
      await globalAuditLedger.append(hasError ? "MISSION_STEP_FAILED" : "MISSION_STEP_OK", {
        missionId: mission.missionId, toolId: step.toolId, durationMs, source,
      });
      if (hasError) {
        await dbService.addAgentLog("error", `🎖️ [MISSION] Paso ${i + 1}/${mission.totalSteps} ('${step.toolId}') falló (${durationMs}ms): ${String((result as any).error)}`, {
          toolName: step.toolId, durationMs, status: "error", source: "mission_runner",
        });
      } else {
        await dbService.addAgentLog("tool", `🎖️ [MISSION] Paso ${i + 1}/${mission.totalSteps} ('${step.toolId}') OK (${durationMs}ms).`, {
          toolName: step.toolId, durationMs, status: "success", source: "mission_runner",
        });
      }
    } catch (bkErr: any) {
      console.error("🎖️ [MISSION] bookkeeping falló tras el dispatch (el resultado del paso no cambia):", bkErr?.message);
    }

    if (hasError) {
      runStep.error = String((result as any).error);
      status = "failed";
      summary = `Misión fallida en el paso ${i + 1} ('${step.toolId}'): ${runStep.error}`;
      break;
    }
  }

  const finishedAt = new Date().toISOString();
  const durationMs = Math.max(1, Date.now() - startedAtMs);
  const pendingSteps = runSteps.filter((s) => s.status === "PENDING").length;

  const finalEventType =
    status === "completed" ? "MISSION_COMPLETED" : status === "halted" ? "MISSION_HALTED" : "MISSION_FAILED";
  await globalAuditLedger.append(finalEventType, {
    missionId: mission.missionId, goal: goalLabel, status, pendingSteps, durationMs, source,
  });
  await dbService.addAgentLog(
    status === "completed" ? "planner" : "error",
    `🎖️ [MISSION] '${mission.missionId}' terminó con estado ${status.toUpperCase()} en ${durationMs}ms. ${summary}`,
    { toolName: "MissionRunner", durationMs, status: status === "completed" ? "success" : "error", source: "mission_runner" }
  );

  return {
    missionId: mission.missionId,
    goal: goalLabel,
    status,
    steps: runSteps,
    pendingSteps,
    startedAt,
    finishedAt,
    durationMs,
    summary,
  };
}

/** Entrada 1: compila un goal con el Mission Compiler y ejecuta el manifiesto. */
export async function executeMission(opts: ExecuteMissionOptions): Promise<MissionRunResult> {
  const source = opts.source ?? "mission";

  const compilation = globalMissionCompiler.compile(opts.goal);
  if (!compilation.manifest || !compilation.manifest.valid) {
    const summary = `Misión no compilable: ${compilation.errors.join(" ") || "manifiesto inválido"}`;
    await globalAuditLedger.append("MISSION_COMPILE_FAILED", {
      goal: opts.goal, errors: compilation.errors, source,
    });
    await dbService.addAgentLog("error", `🎖️ [MISSION] '${opts.goal}' no compiló: ${compilation.errors.join("; ")}`, {
      toolName: "MissionCompiler", status: "error", source: "mission_runner",
    });
    return {
      missionId: "",
      goal: opts.goal,
      status: "failed",
      steps: [],
      pendingSteps: 0,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      durationMs: 1,
      summary,
    };
  }

  const manifest = compilation.manifest;
  const mission: MissionLike = {
    missionId: manifest.missionId,
    totalSteps: manifest.totalSteps,
    steps: manifest.steps.map((s) => ({
      stepNumber: s.stepNumber,
      toolId: s.toolId,
      toolName: s.toolName,
      params: s.params ?? {},
      rollbackAvailable: s.rollbackAvailable,
      isDestructive: s.isDestructive,
    })),
  };
  return runMission(mission, opts.goal, {
    dispatch: opts.dispatch,
    source,
    extraMergedParams: opts.paramsByTool,
  });
}

/** Entrada 2: ejecuta pasos EXPLÍCITOS (plan del LLM real o mandato directo del Creador). */
export async function executePlannedMission(opts: ExecutePlannedOptions): Promise<MissionRunResult> {
  const source = opts.source ?? "mission-planned";
  const plannedBy = opts.plannedBy ?? "manual";
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const missionId = `m_${plannedBy}_${suffix}`;

  const mission: MissionLike = {
    missionId,
    totalSteps: opts.steps.length,
    steps: opts.steps.map((s, i) => {
      const def = globalToolRegistryV2.get(s.toolId);
      return {
        stepNumber: i + 1,
        toolId: s.toolId,
        toolName: def?.name ?? s.toolId,
        params: s.params ?? {},
        rollbackAvailable: Boolean(def?.capabilities?.includes("write")),
        isDestructive: def?.risk === "high",
      };
    }),
  };

  return runMission(mission, opts.goal?.trim() || `misión planificada (${plannedBy})`, {
    dispatch: opts.dispatch,
    source,
  });
}
