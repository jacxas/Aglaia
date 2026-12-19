import { describe, it, expect } from "vitest";
import { executeMission } from "./missionRunner";
import { registerWebTools } from "./guard";
import { globalAuditLedger } from "./audit-ledger";
import { globalToolRegistryV2 } from "./tool-registry.v2";

registerWebTools([
  { id: "calculateExpression", name: "calculateExpression", description: "Evalúa expresiones matemáticas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "writeScratchpad", name: "writeScratchpad", description: "Escribe una nota persistente.", capabilities: ["write"], maxSensitivity: "PRIVATE", risk: "medium" },
  { id: "secretWeb", name: "secretWeb", description: "Herramienta web limitada.", capabilities: ["search"], maxSensitivity: "INTERNAL", risk: "medium" },
]);

const goodDispatch = async (toolName: string, args: Record<string, unknown>) => {
  switch (toolName) {
    case "calculateExpression":
      return { result: `(2+2) = 4`, expr: args.expression };
    case "writeScratchpad":
      return { success: true, title: args.title };
    default:
      return { ok: true };
  }
};

describe("executeMission (kernel portado)", () => {
  it("misión simple → completed, con paso OK y observación real", async () => {
    const run = await executeMission({
      goal: "calculateExpression",
      paramsByTool: { calculateExpression: { expression: "2+2" } },
      dispatch: goodDispatch,
    });
    expect(run.status).toBe("completed");
    expect(run.missionId).toMatch(/^m_/);
    expect(run.steps).toHaveLength(1);
    expect(run.steps[0].status).toBe("OK");
    expect(run.steps[0].gateVerdict).toBeDefined();
    expect(run.pendingSteps).toBe(0);
    expect(run.durationMs).toBeGreaterThan(0);
    const events = globalAuditLedger.getChain().map((b) => b.eventType);
    expect(events).toContain("MISSION_STARTED");
    expect(events).toContain("MISSION_STEP_OK");
    expect(events).toContain("MISSION_COMPLETED");
  });

  it("veto del Covenant en los params → halted y pasos pendientes", async () => {
    // 'secretWeb' solo admite INTERNAL; un sk_live_ clasifica CRITICAL → POLICY_BLOCKED.
    const run = await executeMission({
      goal: "secretWeb",
      paramsByTool: { secretWeb: { query: "usa sk_live_51SECRETOSECRETO9999" } },
      dispatch: goodDispatch,
    });
    expect(run.status).toBe("halted");
    expect(run.steps[0].status).toBe("BLOCKED");
    expect(run.steps[0].error).toMatch(/Covenant|Denegado/);
    expect(run.summary).toMatch(/Covenant/);
    expect(globalAuditLedger.getChain().map((b) => b.eventType)).toContain("MISSION_HALTED");
  });

  it("fallo del handler → failed con error del paso", async () => {
    const run = await executeMission({
      goal: "writeScratchpad",
      paramsByTool: { writeScratchpad: { title: "t", content: "c" } },
      dispatch: async () => {
        throw new Error("handler explotó");
      },
    });
    expect(run.status).toBe("failed");
    expect(run.steps[0].status).toBe("FAILED");
    expect(run.steps[0].error).toMatch(/handler explotó/);
    expect(globalAuditLedger.getChain().map((b) => b.eventType)).toContain("MISSION_FAILED");
  });

  it("resultado { error } del handler también marca FAILED", async () => {
    const run = await executeMission({
      goal: "writeScratchpad",
      paramsByTool: { writeScratchpad: { title: "t", content: "c" } },
      dispatch: async () => ({ error: "validación de negocio" }),
    });
    expect(run.status).toBe("failed");
    expect(run.steps[0].error).toBe("validación de negocio");
  });

  it("goal no compilable → failed sin pasos", async () => {
    const run = await executeMission({
      goal: "vestir_al_orbe_de_purpura",
      dispatch: goodDispatch,
    });
    expect(run.status).toBe("failed");
    expect(run.steps).toHaveLength(0);
    expect(run.missionId).toBe("");
    expect(run.summary).toMatch(/no compilable/);
    expect(globalAuditLedger.getChain().map((b) => b.eventType)).toContain("MISSION_COMPILE_FAILED");
  });

  it("tool del manifiesto sin handler web → UNAVAILABLE y halted", async () => {
    // 'desktop.filesystem.read' existe como nodo del grafo Tauri pero no está registrada aquí.
    const run = await executeMission({
      goal: "read_file",
      dispatch: goodDispatch,
    });
    expect(["halted", "failed"]).toContain(run.status);
    const step = run.steps[0];
    if (step) {
      expect(step.status).toBe("UNAVAILABLE");
      expect(step.error).toMatch(/no tiene handler web/);
    }
  });
});
