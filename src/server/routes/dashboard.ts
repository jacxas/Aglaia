/**
 * Dashboard del Kernel — agregador de datos 100% REALES (Fase 4).
 *
 * Una sola llamada GET /api/dashboard para el panel de comando de la UI.
 * Cada cifra viene del kernel real (Audit Ledger con hash-chain, Trust Engine,
 * Tool Registry V2), del estado de infraestructura (LLM, Telegram, engine,
 * SQLite, healers) y del propio proceso. NADA simulado: si un dato no existe,
 * va vacío o en cero — nunca inventado.
 */
import express from "express";
import fs from "fs";
import path from "path";
import { kernelStatus } from "../../kernel/guard";
import { globalAuditLedger } from "../../kernel/audit-ledger";
import { globalToolRegistryV2 } from "../../kernel/tool-registry.v2";
import { globalTrustEngine } from "../../kernel/trust-engine";
import type { ToolReputation } from "../../kernel/trust-engine";
import { getLlmStatus } from "../../llmProvider";
import { getTelegramStatus } from "../../telegramBridge";
import { localEngine } from "../../engineManager";
import {
  isEnabled as isCodeHealEnabled,
  getStatus as getCodeHealStatus,
} from "../../codeHealer";
import {
  isEnabled as isBizHealEnabled,
  getStatus as getBizHealStatus,
} from "../../businessLogicHealer";
import { dbService } from "../../db";

export interface DashboardDeps {
  toolsRateLimit: express.RequestHandler;
  /** Estado del gate de healers (AGLAIA_ENABLE_HEALERS). */
  healersEnabled: boolean;
}

/** Eventos finales de misión en el Audit Ledger (port del kernel). */
const MISSION_FINAL = new Set(["MISSION_COMPLETED", "MISSION_HALTED", "MISSION_FAILED"]);

function readAppVersion(): string {
  // 1) Inyectada por electron main (app.getVersion()) en la app empaquetada:
  //    la más confiable — sale de los metadatos del ejecutable instalado.
  const injected = process.env.AGLAIA_APP_VERSION;
  if (injected) return injected;
  // 2) package.json subiendo desde __dirname: funciona en dev (raíz del repo)
  //    y en el empaquetado (app.asar/package.json). process.cwd() NO sirve:
  //    el desktop hace chdir(userData) y ahí no hay package.json — bug v0.1.4:
  //    el título mostraba "vdev" en la app instalada.
  let dir = __dirname;
  for (let depth = 0; depth < 6; depth++) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf-8")) as { version?: string };
      if (typeof pkg.version === "string" && pkg.version) return pkg.version;
    } catch {
      // seguir subiendo
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  // 3) Variable de entorno de npm (npm run dev) o, honestamente, "dev".
  return process.env.npm_package_version || "dev";
}

/** Top herramientas por actividad real del Trust Engine (cero números inventados). */
function topTrustTools(limit = 6): Array<{
  toolId: string;
  calls: number;
  successes: number;
  failures: number;
  avgTimeMs: number;
}> {
  const reps: ToolReputation[] = globalTrustEngine.getToolReputations();
  return reps
    .filter((r) => r.calls > 0)
    .sort((a, b) => b.calls - a.calls)
    .slice(0, limit)
    .map((r) => ({
      toolId: r.toolId,
      calls: r.calls,
      successes: r.successes,
      failures: r.failures,
      avgTimeMs: Math.round(r.avgTimeMs),
    }));
}

/** Misiones reales: eventos finales del ledger, más recientes primero. */
function missionSummary(limit = 6) {
  const chain = globalAuditLedger.getChain();
  let completed = 0;
  let halted = 0;
  let failed = 0;
  const recent: Array<{
    missionId: string;
    goal: string;
    status: string;
    durationMs: number;
    timestamp: number;
  }> = [];
  for (const block of chain) {
    if (!MISSION_FINAL.has(block.eventType)) continue;
    const p = (block.payload ?? {}) as Record<string, unknown>;
    if (block.eventType === "MISSION_COMPLETED") completed++;
    else if (block.eventType === "MISSION_HALTED") halted++;
    else failed++;
    if (recent.length < limit) {
      recent.push({
        missionId: String(p.missionId ?? ""),
        goal: String(p.goal ?? ""),
        status: block.eventType.replace("MISSION_", "").toLowerCase(),
        durationMs: typeof p.durationMs === "number" ? p.durationMs : 0,
        timestamp: block.timestamp,
      });
    }
  }
  // El chain es append-only; recientes en orden inverso (más nueva primero).
  recent.reverse();
  return { completed, halted, failed, total: completed + halted + failed, recent };
}

export async function buildDashboardSnapshot(healersEnabled: boolean) {
  const [kernel, dbStats] = await Promise.all([
    kernelStatus(),
    dbService.getDatabaseStats().catch(() => ({})),
  ]);

  return {
    version: readAppVersion(),
    node: process.version,
    uptimeSeconds: Math.round(process.uptime()),
    kernel: {
      orb: {
        state: (kernel.orb as { state?: string })?.state,
        material: (kernel.orb as { material?: string })?.material,
      },
      audit: {
        blocks: kernel.audit.blocks,
        latestHash: kernel.audit.latestHash,
        verify: kernel.audit.verify,
      },
    },
    missions: missionSummary(),
    trust: { topTools: topTrustTools() },
    tools: {
      total: (kernel.inventory as { total?: number })?.total ?? 0,
      byAgent: (kernel.inventory as { byAgent?: Record<string, number> })?.byAgent ?? {},
    },
    llm: getLlmStatus(),
    telegram: getTelegramStatus(),
    engine: localEngine.getStatus(),
    database: dbStats,
    healers: {
      enabled: healersEnabled,
      codeHeal: isCodeHealEnabled(),
      codeHealPatches: getCodeHealStatus(),
      businessHeal: isBizHealEnabled(),
      businessProposals: getBizHealStatus(),
    },
  };
}

export function registerDashboardRoutes(app: express.Express, deps: DashboardDeps): void {
  app.get("/api/dashboard", deps.toolsRateLimit, async (_req, res) => {
    try {
      res.json(await buildDashboardSnapshot(deps.healersEnabled));
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Dashboard snapshot failed" });
    }
  });
}
