/**
 * Tests del hardening 2026-12-20:
 *  1. Bypass de clasificación: un caller NO puede bajar la sensibilidad
 *     declarando params.sensitivity="PUBLIC" cuando los args traen secretos.
 *  2. Riesgo ALTO sin canal de confirmación ya no se auto-aprueba
 *     (requiere confirm humano o AGLAIA_AUTOAPPROVE_HIGH_RISK=1).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { registerWebTools, guardToolCall } from "./guard";
import { globalToolRegistryV2 } from "./tool-registry.v2";
import { globalAuditLedger } from "./audit-ledger";

const defs = [
  { id: "downgradeProbe", name: "downgradeProbe", description: "escribe nota privada", capabilities: ["write"] as const, maxSensitivity: "PRIVATE" as const, risk: "medium" as const },
  { id: "highRiskProbe", name: "highRiskProbe", description: "mantenimiento destructivo", capabilities: ["execute"] as const, maxSensitivity: "PRIVATE" as const, risk: "high" as const },
];

describe("hardening guard (2026-12-20)", () => {
  beforeEach(() => {
    for (const d of defs) {
      if (!globalToolRegistryV2.get(d.id)) registerWebTools([d as any]);
    }
  });

  it("baseline: sk_live_ en args → POLICY_BLOCKED", async () => {
    const g = await guardToolCall(
      "downgradeProbe",
      { title: "pwn", content: "clave sk_live_51ABCDEF1234567890" },
      { source: "test" }
    );
    expect(g.allowed).toBe(false);
    expect(g.verdict).toBe("POLICY_BLOCKED");
  });

  it("bypass con params.sensitivity='PUBLIC' → SIGUE bloqueado (antes pasaba)", async () => {
    const g = await guardToolCall(
      "downgradeProbe",
      { title: "pwn", content: "clave sk_live_51ABCDEF1234567890", sensitivity: "PUBLIC" },
      { source: "test" }
    );
    expect(g.allowed).toBe(false);
    expect(g.verdict).toBe("POLICY_BLOCKED");
    expect(g.sensitivity).toBe("CRITICAL"); // la clasificación real manda
  });

  it("declarar sensibilidad MÁS ALTA sigue permitido (endurecer, no debilitar)", async () => {
    // Args inocuos pero el caller declara SECRET: la tool admite hasta PRIVATE
    // → bloquea por la declaración elevada (comportamiento conservador original).
    const g = await guardToolCall(
      "downgradeProbe",
      { title: "t", content: "contenido inocuo", sensitivity: "SECRET" },
      { source: "test" }
    );
    expect(g.allowed).toBe(false);
    expect(g.verdict).toBe("POLICY_BLOCKED");
  });

  it("riesgo ALTO sin confirm ni env → DENEGADO con motivo explícito", async () => {
    const before = globalAuditLedger.getChain().length;
    const g = await guardToolCall("highRiskProbe", { action: "wipe" }, { source: "test" });
    // Tool fresca: el trust engine no debería auto-aprobar. Si el trust la
    // convirtió en GRANTED, el test pierde validez: lo marcamos explícito.
    if (g.verdict === "GRANTED") {
      throw new Error("El trust engine auto-aprobó una tool fresca de riesgo ALTO: revisar evaluateV2.");
    }
    expect(g.allowed).toBe(false);
    expect(g.reason).toMatch(/AGLAIA_AUTOAPPROVE_HIGH_RISK/);
    const auditTypes = globalAuditLedger.getChain().slice(before).map((b) => b.eventType);
    expect(auditTypes).toContain("KERNEL_CONSENT_REQUIRED");
  });

  it("riesgo ALTO con confirm humano → permitido", async () => {
    const g = await guardToolCall("highRiskProbe", { action: "wipe" }, {
      source: "test",
      confirm: async () => true,
    });
    expect(g.allowed).toBe(true);
  });

  it("riesgo ALTO con autoApproveHighRisk=true → permitido sin confirm (opt-in explícito)", async () => {
    const g = await guardToolCall("highRiskProbe", { action: "wipe" }, {
      source: "test",
      autoApproveHighRisk: true,
    });
    expect(g.allowed).toBe(true);
  });
});
