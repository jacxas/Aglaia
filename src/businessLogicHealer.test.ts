import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  isProtectedFile,
  getStatus,
  getPendingProposals,
  getAppliedProposals,
  getProposal,
  listBackups,
  isEnabled,
  setEnabled,
} from "./businessLogicHealer";

beforeEach(() => {
  vi.clearAllMocks();
  setEnabled(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("businessLogicHealer - protected files", () => {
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
    expect(isProtectedFile("/app/src/businessLogicHealer.ts")).toBe(false);
    expect(isProtectedFile("/app/src/components/App.tsx")).toBe(false);
  });

  it("should protect root-level non-src files", () => {
    expect(isProtectedFile("/app/Dockerfile")).toBe(true);
    expect(isProtectedFile("/app/docker-compose.yml")).toBe(true);
    expect(isProtectedFile("/app/index.html")).toBe(true);
  });

  it("should NOT protect src files even if critical", () => {
    expect(isProtectedFile("/app/src/db.ts")).toBe(false);
    expect(isProtectedFile("/app/src/telegramBridge.ts")).toBe(false);
  });
});

describe("businessLogicHealer - status", () => {
  it("should return initial status", () => {
    const status = getStatus();
    expect(status.enabled).toBe(true);
    expect(typeof status.patternsFound).toBe("number");
    expect(typeof status.proposalsPending).toBe("number");
    expect(typeof status.proposalsApplied).toBe("number");
    expect(typeof status.proposalsRolledBack).toBe("number");
  });

  it("should enable/disable", () => {
    expect(isEnabled()).toBe(true);
    setEnabled(false);
    expect(isEnabled()).toBe(false);
    setEnabled(true);
    expect(isEnabled()).toBe(true);
  });

  it("should return empty pending and applied proposals", () => {
    expect(getPendingProposals()).toEqual([]);
    expect(getAppliedProposals()).toEqual([]);
  });

  it("should return undefined for unknown proposal", () => {
    expect(getProposal("nonexistent-id")).toBeUndefined();
  });

  it("should list backups (empty array)", () => {
    const backups = listBackups();
    expect(Array.isArray(backups)).toBe(true);
  });
});
