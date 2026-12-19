/**
 * Mission Runner — ejecución de misiones compiladas del kernel (port de la jerarquía
 * AGLAIA OS: MissionCompiler → Runtime → ExecutionEngine → PermissionEngine → Tools).
 *
 * Flujo por misión:
 *   goal → globalMissionCompiler.compile() → manifiesto validado
 *        → por cada paso: guardToolCall (Policy → Trust/Permission → Redaction)
 *        → dispatch (handler real de la web) → kernelRecordOutcome (Trust aprende)
 *        → Audit Ledger: MISSION_STARTED / MISSION_STEP_* / MISSION_COMPLETED|HALTED|FAILED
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

export async function executeMission(opts: ExecuteMissionOptions): Promise<MissionRunResult> {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const source = opts.source ?? "mission";

  // ─── 1. Compilar la intención ───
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
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAtMs),
      summary,
    };
  }

  const manifest = compilation.manifest;
  await globalAuditLedger.append("MISSION_STARTED", {
    missionId: manifest.missionId, goal: opts.goal, steps: manifest.totalSteps, source,
  });
  await dbService.addAgentLog("planner", `🎖️ [MISSION] '${manifest.missionId}' compilada (${manifest.totalSteps} paso/s, trust ${manifest.trustScore}/100). Iniciando ejecución bajo el Covenant.`, {
    toolName: "MissionCompiler", status: "success", source: "mission_runner",
  });

  const runSteps: MissionRunStep[] = manifest.steps.map((s) => ({
    stepNumber: s.stepNumber,
    toolId: s.toolId,
    toolName: s.toolName,
    status: "PENDING",
    rollbackAvailable: s.rollbackAvailable,
    isDestructive: s.isDestructive,
  }));

  let status: MissionStatus = "completed";
  let summary = `Misión completada: ${manifest.totalSteps} paso/s ejecutado/s.`;

  for (let i = 0; i < manifest.steps.length; i++) {
    const step = manifest.steps[i];
    const runStep = runSteps[i];
    const params: Record<string, unknown> = {
      ...(step.params ?? {}),
      ...(opts.paramsByTool?.[step.toolId] ?? {}),
    };

    // Tool del manifiesto no registrada en la web (nodo de la era Tauri sin manifest).
    if (!globalToolRegistryV2.get(step.toolId)) {
      runStep.status = "UNAVAILABLE";
      runStep.error = `La herramienta '${step.toolId}' del manifiesto no tiene handler web registrado.`;
      status = "halted";
      summary = `Misión detenida en el paso ${i + 1}: ${runStep.error}`;
      await globalAuditLedger.append("MISSION_STEP_UNAVAILABLE", {
        missionId: manifest.missionId, toolId: step.toolId, source,
      });
      break;
    }

    // ─── 2. Kernel Guard: Policy → Trust/Permission ───
    const gate = await guardToolCall(step.toolId, params, { source });
    runStep.gateVerdict = gate.verdict;
    runStep.trustScore = gate.trustScore;
    if (!gate.allowed) {
      runStep.status = "BLOCKED";
      runStep.error = gate.reason;
      status = "halted";
      summary = `Misión detenida por el Covenant en el paso ${i + 1} ('${step.toolId}'): ${gate.reason}`;
      await globalAuditLedger.append("MISSION_STEP_BLOCKED", {
        missionId: manifest.missionId, toolId: step.toolId,
        verdict: gate.verdict, reason: gate.reason, source,
      });
      await dbService.addAgentLog("error", `🎖️ [MISSION] Paso ${i + 1}/${manifest.totalSteps} ('${step.toolId}') bloqueado: ${gate.reason}`, {
        toolName: step.toolId, status: "blocked", source: "mission_runner",
      });
      break;
    }

    // ─── 3. Ejecutar el handler real ───
    const stepStartedAt = Date.now();
    try {
      const result = await opts.dispatch(step.toolId, params);
      const durationMs = Math.max(1, Date.now() - stepStartedAt);
      const hasError = Boolean(result && typeof result === "object" && "error" in (result as any));

      runStep.status = hasError ? "FAILED" : "OK";
      runStep.observation = result;
      runStep.durationMs = durationMs;
      await kernelRecordOutcome(step.toolId, !hasError, durationMs);
      await globalAuditLedger.append(hasError ? "MISSION_STEP_FAILED" : "MISSION_STEP_OK", {
        missionId: manifest.missionId, toolId: step.toolId, durationMs, source,
      });

      if (hasError) {
        runStep.error = String((result as any).error);
        status = "failed";
        summary = `Misión fallida en el paso ${i + 1} ('${step.toolId}'): ${runStep.error}`;
        await dbService.addAgentLog("error", `🎖️ [MISSION] Paso ${i + 1}/${manifest.totalSteps} ('${step.toolId}') falló (${durationMs}ms): ${runStep.error}`, {
          toolName: step.toolId, durationMs, status: "error", source: "mission_runner",
        });
        break;
      }
      await dbService.addAgentLog("tool", `🎖️ [MISSION] Paso ${i + 1}/${manifest.totalSteps} ('${step.toolId}') OK (${durationMs}ms).`, {
        toolName: step.toolId, durationMs, status: "success", source: "mission_runner",
      });
    } catch (err: any) {
      const durationMs = Math.max(1, Date.now() - stepStartedAt);
      runStep.status = "FAILED";
      runStep.error = err?.message || "Error desconocido del handler.";
      runStep.durationMs = durationMs;
      await kernelRecordOutcome(step.toolId, false, durationMs);
      await globalAuditLedger.append("MISSION_STEP_FAILED", {
        missionId: manifest.missionId, toolId: step.toolId, error: runStep.error, source,
      });
      status = "failed";
      summary = `Misión fallida en el paso ${i + 1} ('${step.toolId}'): ${runStep.error}`;
      await dbService.addAgentLog("error", `🎖️ [MISSION] Paso ${i + 1}/${manifest.totalSteps} lanzó excepción (${durationMs}ms): ${runStep.error}`, {
        toolName: step.toolId, durationMs, status: "error", source: "mission_runner",
      });
      break;
    }
  }

  const finishedAt = new Date().toISOString();
  const durationMs = Math.max(1, Date.now() - startedAtMs);
  const pendingSteps = runSteps.filter((s) => s.status === "PENDING").length;

  const finalEventType =
    status === "completed" ? "MISSION_COMPLETED" : status === "halted" ? "MISSION_HALTED" : "MISSION_FAILED";
  await globalAuditLedger.append(finalEventType, {
    missionId: manifest.missionId, goal: opts.goal, status, pendingSteps, durationMs, source,
  });
  await dbService.addAgentLog(
    status === "completed" ? "planner" : "error",
    `🎖️ [MISSION] '${manifest.missionId}' terminó con estado ${status.toUpperCase()} en ${durationMs}ms. ${summary}`,
    { toolName: "MissionRunner", durationMs, status: status === "completed" ? "success" : "error", source: "mission_runner" }
  );

  return {
    missionId: manifest.missionId,
    goal: opts.goal,
    status,
    steps: runSteps,
    pendingSteps,
    startedAt,
    finishedAt,
    durationMs,
    summary,
  };
}
