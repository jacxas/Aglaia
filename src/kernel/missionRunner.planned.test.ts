import { describe, it, expect } from "vitest";
import { executePlannedMission } from "./missionRunner";
import { registerWebTools } from "./guard";
import { globalAuditLedger } from "./audit-ledger";

// Registro mínimo de tools web (igual patrón que missionRunner.test.ts).
registerWebTools([
  { id: "calculateExpression", name: "calculateExpression", description: "Evalúa expresiones matemáticas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
  { id: "writeScratchpad", name: "writeScratchpad", description: "Escribe una nota persistente.", capabilities: ["write"], maxSensitivity: "PRIVATE", risk: "medium" },
]);

const goodDispatch = async (toolName: string, args: Record<string, unknown>) => {
  switch (toolName) {
    case "calculateExpression":
      return { result: 4, expr: args.expression };
    case "writeScratchpad":
      return { success: true, title: args.title };
    default:
      return { ok: true };
  }
};

describe("executePlannedMission (pasos explícitos del planner LLM real)", () => {
  it("plan del LLM → completed, con gate y outcome auditado", async () => {
    const run = await executePlannedMission({
      steps: [
        { toolId: "calculateExpression", params: { expression: "2+2" } },
        { toolId: "writeScratchpad", params: { title: "plan-llm", content: "resultado real" } },
      ],
      goal: "calculá 2+2 y guardá el resultado",
      plannedBy: "llm",
      dispatch: goodDispatch,
    });
    expect(run.status).toBe("completed");
    expect(run.missionId).toMatch(/^m_llm_/);
    expect(run.steps).toHaveLength(2);
    expect(run.steps.every((s) => s.status === "OK")).toBe(true);
    expect(run.steps[0].gateVerdict).toBeDefined();
    const events = globalAuditLedger.getChain().map((b) => b.eventType);
    expect(events).toContain("MISSION_STARTED");
    expect(events).toContain("MISSION_STEP_OK");
    expect(events).toContain("MISSION_COMPLETED");
  });

  it("veto del Covenant en un paso planificado → halted y sin ejecutar los restantes", async () => {
    const run = await executePlannedMission({
      steps: [
        { toolId: "writeScratchpad", params: { title: "fuga", content: "sk_live_51SECRETO123456789" } },
        { toolId: "calculateExpression", params: { expression: "1+1" } },
      ],
      plannedBy: "llm",
      dispatch: goodDispatch,
    });
    expect(run.status).toBe("halted");
    expect(run.steps[0].status).toBe("BLOCKED");
    expect(run.steps[1].status).toBe("PENDING");
    expect(run.pendingSteps).toBe(1);
    expect(run.summary).toMatch(/Covenant/);
    expect(globalAuditLedger.getChain().map((b) => b.eventType)).toContain("MISSION_HALTED");
  });

  it("toolId inventado por el LLM → UNAVAILABLE y halted (nunca dispatch)", async () => {
    let dispatched = false;
    const run = await executePlannedMission({
      steps: [{ toolId: "desktop.orb.dissolve", params: {} }],
      plannedBy: "llm",
      dispatch: async () => {
        dispatched = true;
        return {};
      },
    });
    expect(run.status).toBe("halted");
    expect(run.steps[0].status).toBe("UNAVAILABLE");
    expect(run.steps[0].error).toMatch(/no tiene handler web/);
    expect(dispatched).toBe(false);
  });

  it("plannedBy manual → missionId m_manual_*", async () => {
    const run = await executePlannedMission({
      steps: [{ toolId: "calculateExpression", params: { expression: "1+1" } }],
      dispatch: goodDispatch,
    });
    expect(run.missionId).toMatch(/^m_manual_/);
    expect(run.status).toBe("completed");
  });
});
