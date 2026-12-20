import { describe, it, expect } from "vitest";
import { PermissionEngine, DEFAULT_PERMISSION_POLICY } from "./PermissionEngine";
import { SovereignEventBus, type ToolManifest } from "./orbiter_kernel";

const mediumTool = {
  id: "tool-write",
  name: "desktop.fs.write",
  risk: "medium" as const,
  domain: "fs",
  execution: "local" as const,
};

const highTool = {
  id: "tool-terminal",
  name: "desktop.terminal.execute",
  risk: "high" as const,
  domain: "terminal",
  execution: "local" as const,
};

const criticalTool = {
  id: "tool-wallet",
  name: "sovereign.wallet.transfer",
  risk: "critical" as const,
  domain: "sovereign",
};

type TestTool = {
  id: string;
  name: string;
  risk: "medium" | "high" | "critical";
  domain: string;
  execution?: "local" | "remote" | "hybrid";
};

function makeCall(tool: TestTool, input: Record<string, any> = { path: "ok.txt" }) {
  return {
    taskId: "task-1",
    stepIndex: 0,
    tool: tool as Pick<ToolManifest, "id" | "name" | "risk"> & Partial<Pick<ToolManifest, "sensitivity" | "domain" | "execution">>,
    input,
  };
}

describe("Prerrogativa del Creador (role-aware PermissionEngine)", () => {
  it("el Creador auto-ejecuta riesgo medio sin confirmación, auditado como creator_privilege", async () => {
    const engine = new PermissionEngine(new SovereignEventBus());
    const result = await engine.interceptCall(makeCall(mediumTool), { role: "creator" });
    expect(result.allowed).toBe(true);
    expect(result.waitedForUser).toBe(false);
    expect(result.resolvedBy).toBe("creator_privilege");
    expect(result.creatorPrivilegeApplied).toBe(true);
    const audit = engine.getAuditTrail();
    expect(audit[0].resolvedBy).toBe("creator_privilege");
    expect(audit[0].reason).toContain("prerrogativa del Creador");
  });

  it("el Creador con riesgo high sigue pidiendo confirmación (techo default: medium)", async () => {
    const engine = new PermissionEngine(new SovereignEventBus());
    const pending: Promise<any> = engine.interceptCall(makeCall(highTool), { role: "creator" });
    // Esperar un tick: la llamada queda pausada esperando confirmación humana.
    await new Promise((r) => setTimeout(r, 20));
    expect(engine.getPendingRequests().length).toBe(1);
    const requestId = engine.getPendingRequests()[0].requestId;
    engine.denyPermission(requestId);
    const result = await pending;
    expect(result.allowed).toBe(false);
    expect(result.resolvedBy).toBe("user_denied");
    expect(result.creatorPrivilegeApplied).toBeUndefined();
  });

  it("con política reformada a 'high', el Creador auto-ejecuta high pero NO critical", async () => {
    const engine = new PermissionEngine(new SovereignEventBus());
    engine.updatePolicy({ creatorAutoAllowMaxRisk: "high" });

    const high = await engine.interceptCall(makeCall(highTool), { role: "creator" });
    expect(high.allowed).toBe(true);
    expect(high.resolvedBy).toBe("creator_privilege");

    // critical: aunque no esté en blockedTools, el techo (high) lo cubre.
    const criticalPending = engine.interceptCall({
      ...makeCall(criticalTool, { amount: 1 }),
      taskId: "task-2",
    }, { role: "creator" });
    await new Promise((r) => setTimeout(r, 20));
    // critical además está en blockedTools por defecto → veto absoluto.
    const critical = await criticalPending;
    expect(critical.allowed).toBe(false);
    expect(critical.resolvedBy).toBe("policy_blocked");
  });

  it("el veto absoluto (blockedTools) NO se levanta por rol de Creador", async () => {
    const engine = new PermissionEngine(new SovereignEventBus());
    // sovereign.wallet.transfer está en blockedTools por defecto (P1).
    const result = await engine.interceptCall(makeCall(criticalTool, { amount: 1 }), { role: "creator" });
    expect(result.allowed).toBe(false);
    expect(result.resolvedBy).toBe("policy_blocked");
  });

  it("un patrón prohibido bloquea al Creador igual que a un invitado", async () => {
    const engine = new PermissionEngine(new SovereignEventBus());
    // 'mkfs.' está en blockedInputPatterns por defecto (P2: veto absoluto).
    const result = await engine.interceptCall(makeCall(mediumTool, { path: "mkfs.ext4 /dev/sda" }), { role: "creator" });
    expect(result.allowed).toBe(false);
    expect(result.resolvedBy).toBe("policy_blocked");
  });

  it("sin rol o como 'user', el comportamiento clásico no cambia", async () => {
    const engine = new PermissionEngine(new SovereignEventBus(), { confirmationTimeoutMs: 30 });
    const guestPending = engine.interceptCall(makeCall(mediumTool), {});
    await new Promise((r) => setTimeout(r, 10));
    expect(engine.getPendingRequests().length).toBe(1);
    // Con timeout 30ms, sin respuesta humana el pedido expira y se deniega solo.
    const guest = await guestPending;
    expect(guest.allowed).toBe(false);
    expect(guest.resolvedBy).toBe("timeout");

    const engine2 = new PermissionEngine(new SovereignEventBus());
    // medium default = confirm → pausa esperando humano; NO await antes de resolver.
    const mediumUserPending = engine2.interceptCall(makeCall(mediumTool), { role: "user" });
    await new Promise((r) => setTimeout(r, 10));
    expect(engine2.getPendingRequests().length).toBe(1);
    engine2.denyPermission(engine2.getPendingRequests()[0].requestId);
    const denied = await mediumUserPending;
    expect(denied.allowed).toBe(false);
    expect(denied.resolvedBy).toBe("user_denied");
  });

  it("creatorAutoAllow=false desactiva la prerrogativa incluso para el Creador", async () => {
    const engine = new PermissionEngine(new SovereignEventBus(), { policy: { creatorAutoAllow: false } });
    const pending = engine.interceptCall(makeCall(mediumTool), { role: "creator" });
    await new Promise((r) => setTimeout(r, 10));
    expect(engine.getPendingRequests().length).toBe(1);
    engine.denyPermission(engine.getPendingRequests()[0].requestId);
    const result = await pending;
    expect(result.allowed).toBe(false);
  });

  it("la política fundacional conserva creatorAutoAllow=true y techo medium", () => {
    expect(DEFAULT_PERMISSION_POLICY.creatorAutoAllow).toBe(true);
    expect(DEFAULT_PERMISSION_POLICY.creatorAutoAllowMaxRisk).toBe("medium");
  });
});
