/**
 * Endpoints del Orbiter Core (kernel compartido, vive en el servidor):
 * catálogo de tools y enriquecimiento de planes con políticas.
 */
import express from "express";
import { TOOL_REGISTRY, OrbiterCore } from "../../orbiter";
import { dbService } from "../../db";

export function registerOrbiterRoutes(app: express.Express): void {
// --- ORBITER CORE AGENT OS ENDPOINTS ---

// Retrieve Tool Catalog
app.get("/api/orbiter/tools", (req, res) => {
  res.json(TOOL_REGISTRY);
});

// Enrich plan step contexts based on user context rules
app.post("/api/orbiter/enrich", async (req, res) => {
  const { steps, userContext } = req.body;
  if (!steps || !Array.isArray(steps) || !userContext) {
    return res.status(400).json({ error: "Missing plan steps or userContext." });
  }

  const startedAt = Date.now();
  try {
    const enrichment = OrbiterCore.enrichPlan(steps, userContext);
    const durationMs = Math.max(1, Date.now() - startedAt);
    const isBlocked = enrichment.overallPolicyStatus === 'blocked';
    
    // Log the planning process to SQLite Memory Vault
    await dbService.addAgentLog(
      'planner', 
      `Planificador Oracular: ${steps.length} pasos analizados. Políticas: [Forzar Local: ${userContext.forceLocal}, Forzar Remoto: ${userContext.forceRemote}, Confidencialidad: ${userContext.dataPolicy}, EU: ${userContext.restrictToEu}]. Resultado global: ${enrichment.overallPolicyStatus.toUpperCase()} (${durationMs}ms)`,
      {
        toolName: 'OraclePlanner',
        durationMs,
        status: isBlocked ? 'blocked' : 'success',
        context: userContext.forceLocal ? 'local' : 'remote',
        source: 'orbiter_enrich'
      }
    );

    res.json(enrichment);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to process Orbiter decision." });
  }
});

}
