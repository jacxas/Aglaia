import { describe, it, expect, afterEach, vi } from "vitest";
import { kernelClient, KernelHttpError } from "./kernelClient";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("kernelClient (Fase 1 — cliente del kernel real)", () => {
  it("plan() hace POST /api/kernel/plan con el goal y parsea la respuesta", async () => {
    const fetchMock = vi.fn(async (url: any, init: any) =>
      new Response(
        JSON.stringify({
          source: "llm",
          provider: "gemini",
          steps: [{ toolId: "writeScratchpad", params: { title: "t", content: "c" } }],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const plan = await kernelClient.plan("escribí una nota");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/kernel/plan");
    // Hardening (Sourcery): el método ES POST — un GET con cuerpo sería rechazado por fetch real.
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.goal).toBe("escribí una nota");
    expect(plan.source).toBe("llm");
    expect(plan.steps[0].toolId).toBe("writeScratchpad");
  });

  it("un veto del Covenant (403 halted) es un RESULTADO en err.payload, no un error opaco", async () => {
    const halted = {
      missionId: "m_llm_x",
      goal: "fuga",
      status: "halted",
      summary: "Misión detenida por el Covenant en el paso 1 ('writeScratchpad'): datos CRITICAL",
      steps: [{ stepNumber: 1, toolId: "writeScratchpad", toolName: "writeScratchpad", status: "BLOCKED" }],
      pendingSteps: 0,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(halted), { status: 403 }))
    );

    try {
      await kernelClient.execute({ goal: "fuga" });
      expect.fail("debía lanzar KernelHttpError");
    } catch (err) {
      expect(err).toBeInstanceOf(KernelHttpError);
      const e = err as KernelHttpError;
      expect(e.status).toBe(403);
      expect(e.message).toContain("Covenant");
      expect((e.payload as any).status).toBe("halted");
      expect((e.payload as any).steps[0].status).toBe("BLOCKED");
    }
  });

  it("status() parsea el Audit Ledger del servidor", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            orb: { state: "idle", material: "gold_liquid" },
            audit: {
              blocks: 42,
              latestHash: "abc123",
              verify: { valid: true },
              recent: [{ index: 41, eventType: "MISSION_COMPLETED", timestamp: "t", hash: "xyz…" }],
            },
          }),
          { status: 200 }
        )
      )
    );
    const status = await kernelClient.status();
    expect(status.audit.blocks).toBe(42);
    expect(status.audit.verify.valid).toBe(true);
    expect(status.orb.material).toBe("gold_liquid");
  });
});
