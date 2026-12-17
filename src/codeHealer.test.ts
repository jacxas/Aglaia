import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  isProtectedFile,
  generateUnifiedDiff,
  parseLLMDiagnosis,
  addLineNumbers,
  getStatus,
  getPendingPatches,
  getAppliedPatches,
  getPatch,
  listBackups,
  isEnabled,
  setEnabled,
} from "./codeHealer";

beforeEach(() => {
  vi.clearAllMocks();
  setEnabled(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("codeHealer - protected files", () => {
  it("should protect package.json", () => {
    expect(isProtectedFile("/app/package.json")).toBe(true);
    expect(isProtectedFile("package.json")).toBe(true);
  });

  it("should protect .env files", () => {
    expect(isProtectedFile("/app/.env")).toBe(true);
    expect(isProtectedFile("/app/.env.example")).toBe(true);
  });

  it("should protect tsconfig.json and vite.config.ts", () => {
    expect(isProtectedFile("/app/tsconfig.json")).toBe(true);
    expect(isProtectedFile("/app/vite.config.ts")).toBe(true);
  });

  it("should NOT protect src files", () => {
    expect(isProtectedFile("/app/src/server.ts")).toBe(false);
    expect(isProtectedFile("/app/src/codeHealer.ts")).toBe(false);
    expect(isProtectedFile("/app/src/components/App.tsx")).toBe(false);
  });

  it("should protect root-level non-src files", () => {
    expect(isProtectedFile("/app/Dockerfile")).toBe(true);
    expect(isProtectedFile("/app/docker-compose.yml")).toBe(true);
    expect(isProtectedFile("/app/index.html")).toBe(true);
  });
});

describe("codeHealer - diff generation", () => {
  it("should generate unified diff for changed lines", () => {
    const original = "line1\nline2\nline3\n";
    const proposed = "line1\nline2-CHANGED\nline3\n";
    const diff = generateUnifiedDiff("test.ts", original, proposed);
    expect(diff).toContain("--- a/test.ts");
    expect(diff).toContain("+++ b/test.ts");
    expect(diff).toContain("-line2");
    expect(diff).toContain("+line2-CHANGED");
  });

  it("should handle added lines", () => {
    const original = "line1\nline2\n";
    const proposed = "line1\nnewLine\nline2\n";
    const diff = generateUnifiedDiff("test.ts", original, proposed);
    expect(diff).toContain("+newLine");
  });

  it("should handle removed lines", () => {
    const original = "line1\nremoveMe\nline2\n";
    const proposed = "line1\nline2\n";
    const diff = generateUnifiedDiff("test.ts", original, proposed);
    expect(diff).toContain("-removeMe");
  });
});

describe("codeHealer - LLM diagnosis parsing", () => {
  it("should parse valid LLM response", () => {
    const content = `DIAGNOSTICO: El import de foo no existe.
CORRECCION: import { foo } from './bar';
CONFIANZA: 90`;
    const result = parseLLMDiagnosis(content, []);
    expect(result.reasoning).toContain("foo");
    expect(result.proposedFix).toContain("import { foo } from './bar'");
    expect(result.confidence).toBe(90);
  });

  it("should parse empty fix as no actions", () => {
    const content = `DIAGNOSTICO: No sé cómo arreglar esto.
CORRECCION:
CONFIANZA: 0`;
    const result = parseLLMDiagnosis(content, []);
    expect(result.confidence).toBe(0);
    expect(result.proposedFix).toBe("");
  });
});

describe("codeHealer - line numbers", () => {
  it("should add line numbers to content", () => {
    const content = "linea1\nlinea2\nlinea3";
    const result = addLineNumbers(content);
    expect(result).toContain("0001: linea1");
    expect(result).toContain("0002: linea2");
    expect(result).toContain("0003: linea3");
  });
});

describe("codeHealer - status", () => {
  it("should return initial status", () => {
    const status = getStatus();
    expect(status.enabled).toBe(true);
    expect(typeof status.issuesFound).toBe("number");
    expect(typeof status.patchesPending).toBe("number");
    expect(typeof status.patchesApplied).toBe("number");
    expect(typeof status.patchesRolledBack).toBe("number");
  });

  it("should enable/disable", () => {
    expect(isEnabled()).toBe(true);
    setEnabled(false);
    expect(isEnabled()).toBe(false);
    setEnabled(true);
    expect(isEnabled()).toBe(true);
  });

  it("should return empty pending and applied patches", () => {
    expect(getPendingPatches()).toEqual([]);
    expect(getAppliedPatches()).toEqual([]);
  });

  it("should return undefined for unknown patch", () => {
    expect(getPatch("nonexistent-id")).toBeUndefined();
  });

  it("should list backups (empty if no dir)", () => {
    const backups = listBackups();
    expect(Array.isArray(backups)).toBe(true);
  });
});
