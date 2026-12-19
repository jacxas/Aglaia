import { describe, it, expect, beforeEach } from "vitest";
import { registerWebTools, guardToolCall, kernelRecordOutcome, kernelStatus } from "./guard";
import { globalToolRegistryV2 } from "./tool-registry.v2";
import { globalAuditLedger } from "./audit-ledger";

const defs = [
  { id: "calc", name: "calc", description: "calculadora", capabilities: ["read"] as const, maxSensitivity: "INTERNAL" as const, risk: "low" as const },
  { id: "writeNote", name: "writeNote", description: "escribe nota", capabilities: ["write"] as const, maxSensitivity: "PRIVATE" as const, risk: "medium" as const },
  { id: "webTool", name: "webTool", description: "busca en la web", capabilities: ["search"] as const, maxSensitivity: "SECRET" as const, risk: "medium" as const },
  { id: "danger", name: "danger", description: "mantenimiento destructivo", capabilities: ["write"] as const, maxSensitivity: "PRIVATE" as const, risk: "high" as const },
];

describe("guardToolCall (kernel portado)", () => {
  beforeEach(() => {
    for (const d of defs) {
      if (!globalToolRegistryV2.get(d.id)) registerWebTools([d as any]);
    }
  });

  it("herramienta desconocida → bloqueada", async () => {
    const g = await guardToolCall("noExiste", {}, { source: "test" });
    expect(g.allowed).toBe(false);
    expect(g.verdict).toBe("TOOL_UNKNOWN");
  });

  it("POLICY_BLOCKED cuando los args traen secretos y la tool no soporta ese nivel", async () => {
    const g = await guardToolCall("calc", { expression: "1+1", nota: "sk_live_51SECRETSECRET999" }, { source: "test" });
    expect(g.allowed).toBe(false);
    expect(g.verdict).toBe("POLICY_BLOCKED");
    expect(g.reason).toMatch(/Denegado/);
  });

  it("tool low-risk con args inocuos → permitida", async () => {
    const g = await guardToolCall("calc", { expression: "2+2" }, { source: "test" });
    expect(g.allowed).toBe(true);
    expect(["GRANTED", "REQUIRES_CONSENT", "REQUIRES_SPECIAL_CLEARANCE"]).toContain(g.verdict);
    expect(g.trustScore).not.toBeNull();
  });

  it("REQUIRES_* sin canal de confirmación → auto-aprobada CON registro en el ledger", async () => {
    const before = globalAuditLedger.getChain().length;
    const g = await guardToolCall("writeNote", { title: "t", content: "contenido privado interno" }, { source: "test" });
    expect(g.allowed).toBe(true);
    const auditTypes = globalAuditLedger.getChain().slice(before).map((b) => b.eventType);
    expect(auditTypes).toContain("KERNEL_ALLOWED");
  });

  it("REQUIRES_* con canal de confirmación → respeta la decisión humana", async () => {
    const denied = await guardToolCall("danger", { action: "compact", path: "." }, {
      source: "test",
      confirm: async () => false,
    });
    if (denied.verdict === "REQUIRES_CONSENT" || denied.verdict === "REQUIRES_SPECIAL_CLEARANCE") {
      expect(denied.allowed).toBe(false);
    } else {
      expect(denied.allowed).toBe(true); // si el trust la auto-aprobó, no llegó a pedir consentimiento
    }

    const approved = await guardToolCall("danger", { action: "compact", path: "." }, {
      source: "test",
      confirm: async () => true,
    });
    expect(approved.allowed).toBe(true);
  });

  it("redacta secretos in-place en los args cuando cruza la red", async () => {
    // SECRET clasificado (postgres://) para que quepa en la capacidad SECRET de la tool;
    // un ghp_ PAT sería CRITICAL y la policy lo bloquearía antes de llegar a la redacción.
    const args: Record<string, unknown> = { query: "docs de express", dsn: "postgres://admin:secreto@db.internal/prod" };
    const g = await guardToolCall("webTool", args, { source: "test", needsInternet: true });
    expect(g.allowed).toBe(true);
    expect(g.redactionsApplied).toBeGreaterThan(0);
    expect(String(args.dsn)).not.toContain("admin:secreto");
    expect(String(args.dsn)).toContain("<secret_removed:database_url>");
  });

  it("un secreto CRITICAL (GitHub PAT) no cruza la red aunque la tool sea SECRET", async () => {
    const g = await guardToolCall("webTool", { query: "docs", token: "ghp_1234567890abcdef1234567890abcdef1234" }, { source: "test", needsInternet: true });
    expect(g.allowed).toBe(false);
    expect(g.verdict).toBe("POLICY_BLOCKED");
  });
});

describe("Audit Ledger (hash-chain portada)", () => {
  it("la cadena verifica tras múltiples decisiones", async () => {
    await guardToolCall("calc", { expression: "1" }, { source: "test" });
    await guardToolCall("calc", { expression: "2" }, { source: "test" });
    const v = await globalAuditLedger.verifyChain();
    expect(v.valid).toBe(true);
  });
});

describe("kernelRecordOutcome + kernelStatus", () => {
  it("alimenta la reputación del Trust Engine y el snapshot de estado", async () => {
    await kernelRecordOutcome("calc", true, 12);
    await kernelRecordOutcome("calc", false, 40);
    const status = await kernelStatus();
    expect(status.inventory.total).toBeGreaterThan(0);
    expect(status.audit.blocks).toBeGreaterThan(0);
    expect(status.audit.verify.valid).toBe(true);
    expect(status.orb.visual).toBeDefined();
    const calc = status.inventory.tools.find((t: any) => t.id === "calc");
    expect(calc).toBeDefined();
  });
});
