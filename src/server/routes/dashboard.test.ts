import { describe, it, expect } from "vitest";
import { buildDashboardSnapshot } from "./dashboard";
import { globalAuditLedger } from "../../kernel/audit-ledger";
import { registerWebTools } from "../../kernel/guard";

// Sembrar una misión REAL en el ledger para verificar el resumen.
registerWebTools([
  { id: "calculateExpression", name: "calculateExpression", description: "Evalúa expresiones matemáticas.", capabilities: ["read"], maxSensitivity: "INTERNAL", risk: "low" },
]);

describe("buildDashboardSnapshot (Fase 4 — dashboard 100% real)", () => {
  it("prefiere AGLAIA_APP_VERSION (inyectada por electron) sobre package.json", async () => {
    process.env.AGLAIA_APP_VERSION = "9.9.9-test";
    try {
      const snap = await buildDashboardSnapshot(false);
      expect(snap.version).toBe("9.9.9-test");
    } finally {
      delete process.env.AGLAIA_APP_VERSION;
    }
  });

  it("expone la estructura completa con datos reales del kernel", async () => {
    await globalAuditLedger.append("MISSION_COMPLETED", {
      missionId: "m_test_dash_1",
      goal: "misión de prueba del dashboard",
      status: "completed",
      durationMs: 42,
    });

    const snap = await buildDashboardSnapshot(false);

    expect(snap.version).toMatch(/^[\w.-]+$/);
    expect(snap.node).toMatch(/^v\d+/);
    expect(typeof snap.uptimeSeconds).toBe("number");

    expect(snap.kernel.audit.verify.valid).toBe(true);
    expect(snap.kernel.audit.blocks).toBeGreaterThan(0);

    expect(snap.missions.completed).toBeGreaterThanOrEqual(1);
    const mine = snap.missions.recent.find((m) => m.missionId === "m_test_dash_1");
    expect(mine).toBeDefined();
    expect(mine!.status).toBe("completed");
    expect(mine!.durationMs).toBe(42);
    expect(mine!.goal).toContain("dashboard");

    expect(Array.isArray(snap.trust.topTools)).toBe(true);
    // El ledger ya registró kernel events; trust puede estar vacío en test — shape sí.
    for (const t of snap.trust.topTools) {
      expect(t.calls).toBeGreaterThan(0);
      expect(typeof t.avgTimeMs).toBe("number");
    }

    expect(snap.tools.total).toBeGreaterThanOrEqual(0);
    expect(snap.llm).toHaveProperty("provider");
    expect(snap.llm).toHaveProperty("configured");
    expect(snap.telegram).toHaveProperty("enabled");
    expect(snap.healers).toEqual(
      expect.objectContaining({ enabled: false, codeHeal: expect.any(Boolean), businessHeal: expect.any(Boolean) })
    );
    expect(snap.database).toBeTypeOf("object");
  });

  it("cuenta halted y failed por separado desde el ledger", async () => {
    const before = await buildDashboardSnapshot(false);
    await globalAuditLedger.append("MISSION_HALTED", { missionId: "m_h_1", goal: "g", durationMs: 1 });
    await globalAuditLedger.append("MISSION_FAILED", { missionId: "m_f_1", goal: "g", durationMs: 2 });

    const after = await buildDashboardSnapshot(false);
    expect(after.missions.halted).toBe(before.missions.halted + 1);
    expect(after.missions.failed).toBe(before.missions.failed + 1);
    expect(after.missions.total).toBe(before.missions.total + 2);
  });
});
