import { describe, it, expect } from "vitest";
import { SecretDetector, PathRedactor, RedactionEngine } from "./redaction-engine";

describe("SecretDetector (portado de AGLAIA OS)", () => {
  it("elimina claves Stripe live/test", () => {
    const r = new SecretDetector().redact("pago con sk_live_51NABC1234567890123 y sk_test_51XYZ9876543210");
    expect(r.output).not.toContain("sk_live_51NABC");
    expect(r.output).toContain("<secret_removed:stripe_live>");
    expect(r.redactions).toBe(2);
  });

  it("elimina GitHub PAT y AWS key", () => {
    const r = new SecretDetector().redact(
      "ghp_1234567890abcdef1234567890abcdef1234 y AKIAIOSFODNN7EXAMPLE"
    );
    expect(r.output).toContain("<secret_removed:github_pat>");
    expect(r.output).toContain("<secret_removed:aws_key_id>");
  });

  it("elimina URLs de base de datos", () => {
    const r = new SecretDetector().redact("DB=postgres://admin:secreto@db.internal/prod");
    expect(r.output).not.toContain("admin:secreto");
    expect(r.output).toContain("<secret_removed:database_url>");
  });

  it("elimina JWT de tres segmentos", () => {
    const r = new SecretDetector().redact(
      "token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c fin"
    );
    expect(r.output).toContain("<secret_removed:jwt>");
  });

  it("elimina asignaciones API_KEY= y TOKEN=", () => {
    const r = new SecretDetector().redact("API_KEY=sk-abc123def456\nTOKEN=gh-secret-xyz");
    expect(r.output).toContain("API_KEY=<secret_removed>");
    expect(r.output).toContain("TOKEN=<secret_removed>");
  });

  it("no toca texto inocuo", () => {
    const r = new SecretDetector().redact("hola, ¿cómo compilas TypeScript sin warnings?");
    expect(r.redactions).toBe(0);
    expect(r.output).toBe("hola, ¿cómo compilas TypeScript sin warnings?");
  });
});

describe("PathRedactor", () => {
  it("anonimiza rutas locales de usuario", () => {
    const r = new PathRedactor().redact("mirá C:\\Users\\JACXAS\\secreto.txt y /home/javier/notas.md");
    expect(r.output).toContain("<local_user_path>");
    expect(r.output).not.toContain("JACXAS");
    expect(r.output).not.toContain("javier");
  });
});

describe("RedactionEngine.pipeline completo", () => {
  it("encadena las 5 etapas y reporta total", () => {
    const report = new RedactionEngine().sanitize(
      "C:\\Users\\Carlos\\billing usa sk_live_51SECRETSECRET con postgres://u:p@db/x"
    );
    expect(report.steps.map((s) => s.stage)).toEqual([
      "PathRedactor", "NameRedactor", "SecretDetector", "CodeSummarizer", "PromptBuilder",
    ]);
    expect(report.totalRedactions).toBeGreaterThan(0);
    expect(report.sanitized).not.toContain("sk_live_51SECRETSECRET");
    expect(report.sanitized).not.toContain("Carlos");
  });
});
