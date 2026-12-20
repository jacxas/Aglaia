/**
 * Patrones de secretos añadidos en el hardening 2026-12-20:
 * Anthropic (sk-ant-), OpenAI project (sk-proj-), Google (AIza…),
 * GitHub fine-grained (github_pat_), GitLab (glpat-).
 */
import { describe, it, expect } from "vitest";
import { SecretDetector } from "./redaction-engine";
import { globalPolicyEngine } from "./policy-engine";

describe("SecretDetector — patrones nuevos", () => {
  const detector = new SecretDetector();

  it("redacta claves Anthropic (sk-ant-…)", () => {
    const r = detector.redact("usa esta clave sk-ant-api03-AAAA BBBBCCCC1111 para el test");
    expect(r.output).toContain("<secret_removed:anthropic_key>");
    expect(r.output).not.toContain("sk-ant-api03");
    expect(r.redactions).toBeGreaterThan(0);
  });

  it("redacta claves Google (AIza…)", () => {
    // Clave suelta en texto libre
    const r = detector.redact("mi clave es AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ1234567 saludos");
    expect(r.output).toContain("<secret_removed:google_api_key>");
    expect(r.output).not.toContain("AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ");
    // Clave en formato KEY= (el patrón API_KEY= aplica después y consolida el marcador)
    const r2 = detector.redact("GEMINI_API_KEY=AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ1234567");
    expect(r2.output).not.toContain("AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(r2.redactions).toBeGreaterThan(0);
  });

  it("redacta GitHub fine-grained PAT y GitLab PAT", () => {
    const r = detector.redact(
      "tokens: github_pat_11AAAAAAA0AAAAAAAAAAAA9999 y glpat-AAAAAAAAAAAAAAAAAAAA"
    );
    expect(r.output).toContain("<secret_removed:github_finegrained_pat>");
    expect(r.output).toContain("<secret_removed:gitlab_pat>");
    expect(r.output).not.toContain("github_pat_11AAAAAAA0");
  });

  it("los patrones nuevos clasifican CRITICAL en el Policy Engine", () => {
    expect(globalPolicyEngine.classify("key sk-ant-api03-AAAAAAAAAAAAAA").level).toBe("CRITICAL");
    expect(globalPolicyEngine.classify("key AIzaSyABCDEFGHIJKLMNOPQRSTUVWXY12345678").level).toBe("CRITICAL");
    // Texto inocuo sigue siendo PUBLIC (sin falsos positivos evidentes).
    expect(globalPolicyEngine.classify("hola mundo, esto es una prueba de estilo").level).toBe("PUBLIC");
  });
});
