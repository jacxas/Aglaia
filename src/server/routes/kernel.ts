/**
 * Kernel REAL (port AGLAIA OS): status, Capability Graph, Mission Compiler
 * (dry-run), planner LLM real (/plan) y Mission Runner (/mission/execute).
 */
import express from "express";
import { kernelStatus, redactSecretsText } from "../../kernel/guard";
import { globalMissionCompiler } from "../../kernel/mission-compiler";
import { globalToolRegistryV2 } from "../../kernel/tool-registry.v2";
import { globalCapabilityGraph } from "../../kernel/capability-graph";
import { executeMission, executePlannedMission } from "../../kernel/missionRunner";
import { generateWebPlan } from "../../llmPlanner";
import type { ToolManifest } from "../../orbiter_kernel";
import { dbService } from "../../db";

export interface KernelRoutesDeps {
  missionRateLimit: express.RequestHandler;
  executeWebTool: (toolName: string, args: Record<string, unknown>) => Promise<unknown>;
  realHandlersEnabled: boolean;
  realDesktopTools: Set<string>;
}

export function registerKernelRoutes(app: express.Express, deps: KernelRoutesDeps): void {
  const { missionRateLimit, executeWebTool, realHandlersEnabled, realDesktopTools } = deps;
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
      ...(realHandlersEnabled ? [...realDesktopTools] : []),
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

}
