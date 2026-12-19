import { describe, it, expect } from "vitest";
import { globalPolicyEngine } from "./policy-engine";

describe("PolicyEngine.classify (portado de AGLAIA OS)", () => {
  it("texto inocuo → PUBLIC", () => {
    const c = globalPolicyEngine.classify("explícame cómo funciona un render loop en React");
    expect(c.level).toBe("PUBLIC");
    expect(c.detectedSignals).toHaveLength(0);
  });

  it("clave Stripe live → CRITICAL", () => {
    const c = globalPolicyEngine.classify("usa esta key sk_live_51NABC123456 para el pago");
    expect(c.level).toBe("CRITICAL");
    expect(c.detectedSignals.join(" ")).toMatch(/Stripe/i);
  });

  it("URL de base de datos → SECRET", () => {
    const c = globalPolicyEngine.classify("conéctate con postgres://admin:pass@db.internal/acme");
    expect(c.level).toBe("SECRET");
  });

  it("ruta local de usuario → PRIVATE", () => {
    const c = globalPolicyEngine.classify("revisá C:\\Users\\JACXAS\\Desktop\\proyectos");
    expect(c.level).toBe("PRIVATE");
  });

  it("clave privada RSA → CRITICAL", () => {
    const c = globalPolicyEngine.classify("el archivo contiene id_rsa y private_key");
    expect(c.level).toBe("CRITICAL");
  });
});

describe("PolicyEngine.evaluate", () => {
  it("deniega cuando la herramienta no soporta la sensibilidad pedida", () => {
    const d = globalPolicyEngine.evaluate("SECRET", "INTERNAL", "low", false);
    expect(d.allowed).toBe(false);
    expect(d.reason).toMatch(/Denegado/);
  });

  it("exige aprobación para SECRET que cruza la red", () => {
    const d = globalPolicyEngine.evaluate("SECRET", "SECRET", "low", true);
    expect(d.allowed).toBe(true);
    expect(d.requiresApproval).toBe(true);
    expect(d.redactionRequired).toBe(true);
  });

  it("permite PUBLIC local sin aprobación", () => {
    const d = globalPolicyEngine.evaluate("PUBLIC", "INTERNAL", "low", false);
    expect(d.allowed).toBe(true);
    expect(d.requiresApproval).toBe(false);
    expect(d.redactionRequired).toBe(false);
  });
});
