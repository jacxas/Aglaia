/**
 * Rutas de datos: mensajes, scratchpads, logs (GET/POST/clear/seed), analytics
 * y toda la superficie SQLite (backup, stats, compact, tables, query, health).
 */
import express from "express";
import { dbService } from "../../db";
import { analyzeAgentLogs } from "../../logAnalytics";

export function registerDataRoutes(app: express.Express): void {
// Get current self-selected appearance
app.get("/api/appearance", async (_req, res) => {
  try {
    const appearance = await dbService.getAppearance();
    res.json(appearance);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update appearance manually (from UI) or programmatically
app.post("/api/appearance", async (req, res) => {
  try {
    const updated = await dbService.saveAppearance(req.body || {}, 'user');
    await dbService.addAgentLog(
      'info',
      `Apariencia actualizada: ${updated.orbShape} / ${updated.orbMaterial} / ${updated.accentPalette} / ${updated.voiceTypography}`,
      { toolName: 'setSelfAppearance', status: 'success', context: 'local', source: 'appearance' }
    );
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Reset appearance to defaults
app.post("/api/appearance/reset", async (_req, res) => {
  try {
    const reset = await dbService.resetAppearance();
    res.json(reset);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get persistent message history
app.get("/api/messages", async (req, res) => {
  try {
    const history = await dbService.getMessages();
    res.json(history);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Clear persistent message history
app.post("/api/messages/clear", async (req, res) => {
  try {
    await dbService.clearMessages();
    await dbService.addAgentLog('info', 'Chat history cleared in SQLite database.');
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Scratchpads
app.get("/api/scratchpads", async (req, res) => {
  try {
    const notes = await dbService.getScratchpads();
    res.json(notes);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create/Update Scratchpad
app.post("/api/scratchpads", async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: "Title and content are required." });
  }
  try {
    const sanitizedTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_').toLowerCase();
    await dbService.saveScratchpad(sanitizedTitle, content);
    await dbService.addAgentLog('info', `Manual update: Saved scratchpad '${sanitizedTitle}'`);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Scratchpad
app.delete("/api/scratchpads/:title", async (req, res) => {
  try {
    const title = req.params.title;
    await dbService.deleteScratchpad(title);
    await dbService.addAgentLog('info', `Manual update: Deleted scratchpad '${title}'`);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Live Agent Logs (Thought process)
app.get("/api/logs", async (req, res) => {
  try {
    const logs = await dbService.getAgentLogs();
    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Add custom log entry
app.post("/api/logs", async (req, res) => {
  try {
    // Hardening 2026-12-21: /api/logs alimentaba los scans LLM de los healers
    // con contenido arbitrario (envenenamiento de logs) sin límites de tamaño.
    const rawType = req.body?.type;
    const rawMessage = req.body?.message;
    const type = typeof rawType === "string" ? rawType.slice(0, 120) : "";
    const message = typeof rawMessage === "string" ? rawMessage.slice(0, 8000) : "";
    let meta = req.body?.meta;
    if (meta != null) {
      try {
        if (JSON.stringify(meta).length > 8000) meta = { truncated: true };
      } catch {
        meta = null;
      }
    }
    const createdAtMs =
      typeof req.body?.createdAtMs === "number" ? req.body.createdAtMs : undefined;
    if (!type || !message) {
      return res.status(400).json({ error: "Type and message are required." });
    }
    await dbService.addAgentLog(type, message, meta, undefined, createdAtMs);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Clear Logs
app.post("/api/logs/clear", async (req, res) => {
  try {
    await dbService.clearAgentLogs();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Computed Agent Log Analytics
app.get("/api/analytics", async (req, res) => {
  try {
    const logs = await dbService.getAgentLogs();
    const summary = analyzeAgentLogs(logs);
    res.json(summary);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Download SQLite Database Backup (.db)
app.get("/api/database/backup", async (req, res) => {
  const startedAt = Date.now();
  try {
    const backup = await dbService.createSqliteBackup();
    const durationMs = Math.max(1, Date.now() - startedAt);

    await dbService.addAgentLog(
      "info",
      `SQLite database backup downloaded (${backup.filename}: ${backup.stats.agentLogs} logs, ${backup.stats.scratchpads} scratchpads, ${backup.stats.messages} messages) in ${durationMs}ms.`,
      {
        toolName: "SQLiteBackup",
        durationMs,
        status: "success",
        context: "local",
        source: "database_backup",
      }
    );

    res.setHeader("Content-Type", "application/vnd.sqlite3");
    res.setHeader("Content-Disposition", `attachment; filename="${backup.filename}"`);
    res.setHeader("Content-Length", String(backup.buffer.length));
    res.setHeader("X-Backup-Filename", backup.filename);
    res.setHeader("X-Backup-Stats", JSON.stringify(backup.stats));
    res.send(backup.buffer);
  } catch (err: any) {
    console.error("Failed to generate SQLite database backup:", err);
    res.status(500).json({ error: err.message || "Failed to generate SQLite database backup." });
  }
});

// Get SQLite Auto-Vacuum & Storage Fragmentation Stats
app.get("/api/database/stats", async (req, res) => {
  try {
    const stats = await dbService.getDatabaseStats();
    res.json(stats);
  } catch (err: any) {
    console.error("Failed to fetch SQLite database stats:", err);
    res.status(500).json({ error: err.message || "Failed to fetch SQLite database stats." });
  }
});

// Trigger Manual SQLite Database Compaction (VACUUM + PRAGMA optimize)
app.post("/api/database/compact", async (req, res) => {
  try {
    const result = await dbService.compactDatabase();
    const reclaimedKb = (result.reclaimedBytes / 1024).toFixed(1);
    const freedPages = Math.max(0, result.freelistBefore - result.freelistAfter);

    await dbService.addAgentLog(
      "info",
      `SQLite database compacted in ${result.durationMs}ms (Auto-Vacuum: ${result.autoVacuumMode}; Reclaimed ${result.reclaimedBytes} B / ${reclaimedKb} KB; Freelist ${result.freelistBefore} -> ${result.freelistAfter} pages, freed ${freedPages}).`,
      {
        toolName: "SQLiteCompact",
        durationMs: result.durationMs,
        status: "success",
        context: "local",
        source: "database_compact",
      }
    );

    const stats = await dbService.getDatabaseStats();
    res.json({
      success: true,
      ...result,
      stats,
    });
  } catch (err: any) {
    console.error("Failed to compact SQLite database:", err);
    res.status(500).json({ error: err.message || "Failed to compact SQLite database." });
  }
});

// List SQLite Tables and Raw Schemas (DDL, Columns, Indexes)
app.get("/api/database/tables", async (req, res) => {
  try {
    const tables = await dbService.getSqliteTablesSchema();
    res.json({ tables });
  } catch (err: any) {
    console.error("Failed to read SQLite table schemas:", err);
    res.status(500).json({ error: err.message || "Failed to read SQLite table schemas." });
  }
});

// Browse Rows of a Specific SQLite Table with Search, Sorting & Pagination
app.get("/api/database/tables/:tableName/rows", async (req, res) => {
  try {
    const tableName = req.params.tableName;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 25;
    const offset = req.query.offset ? Number(req.query.offset) : 0;
    const sortColumn = typeof req.query.sortColumn === "string" ? req.query.sortColumn : undefined;
    const sortDir =
      req.query.sortDir === "ASC" || req.query.sortDir === "DESC"
        ? req.query.sortDir
        : undefined;

    const result = await dbService.browseSqliteTable({
      tableName,
      search,
      limit,
      offset,
      sortColumn,
      sortDir,
    });
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || "Failed to browse SQLite table.";
    const status = msg.startsWith("Unknown SQLite table") ? 404 : 500;
    res.status(status).json({ error: msg });
  }
});

// Execute Read-Only SQL Query against Local SQLite Database
app.post("/api/database/query", async (req, res) => {
  const { sql } = req.body || {};
  if (!sql || typeof sql !== "string") {
    return res.status(400).json({ error: "A SQL query string is required." });
  }

  try {
    const result = await dbService.executeReadOnlySqlQuery(sql);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: err?.message || "Failed to execute SQL query.",
    });
  }
});

// Get SQLite Database Health Diagnostics (Page Fragmentation, Cache Hit Ratio, Table & Index Health)
app.get("/api/database/health", async (req, res) => {
  try {
    const recordSample = req.query.sample !== "false";
    const report = await dbService.getDatabaseHealthReport(recordSample);
    res.json(report);
  } catch (err: any) {
    console.error("Failed to collect SQLite database health report:", err);
    res.status(500).json({ error: err.message || "Failed to collect SQLite database health report." });
  }
});


// Seed Sample Agent Execution Telemetry into Log Store
app.post("/api/logs/seed", async (req, res) => {
  try {
    const now = Date.now();
    const sampleEvents: Array<{
      offsetMs: number;
      type: string;
      message: string;
      meta: { toolName: string; durationMs?: number; status: "success" | "error" | "blocked" | "info"; context: "local" | "remote" | "blocked"; source: string };
    }> = [
      {
        offsetMs: -500000,
        type: "heartbeat",
        message: "[HEARTBEAT] Routine local SQLite vault & NPU keepalive check OK.",
        meta: { toolName: "SystemHeartbeat", status: "info", context: "local", source: "heartbeat" }
      },
      {
        offsetMs: -480000,
        type: "planner",
        message: "Planificador Oracular: 3 pasos analizados. Resultado global: APPROVED",
        meta: { toolName: "OraclePlanner", durationMs: 42, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -440000,
        type: "info",
        message: "Tool 'getSystemInfo' returned hardware telemetry in 38ms.",
        meta: { toolName: "getSystemInfo", durationMs: 38, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -410000,
        type: "heartbeat",
        message: "[HEARTBEAT] Routine SovereignEventBus health check — all subscribers responsive.",
        meta: { toolName: "SystemHeartbeat", status: "info", context: "local", source: "heartbeat" }
      },
      {
        offsetMs: -395000,
        type: "info",
        message: "Tool 'listScratchpads' returned 3 codicils in 24ms.",
        meta: { toolName: "listScratchpads", durationMs: 24, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -340000,
        type: "info",
        message: "Tool 'calculateExpression' returned: 120 * 4.5 + 25 = 565 (19ms).",
        meta: { toolName: "calculateExpression", durationMs: 19, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -290000,
        type: "tool",
        message: "🔒 [SANTUARIO LOCAL] Ejecutando 'CodeAgent.analyze_ast' - Completado en 312ms.",
        meta: { toolName: "CodeAgent.analyze_ast", durationMs: 312, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -245000,
        type: "error",
        message: "🚫 [VETO DE POLÍTICA] Ejecutando 'BrowserAgent.external_post' - Bloqueado por credenciales detectadas (14ms).",
        meta: { toolName: "BrowserAgent.external_post", durationMs: 14, status: "blocked", context: "blocked", source: "sample_seed" }
      },
      {
        offsetMs: -215000,
        type: "heartbeat",
        message: "[HEARTBEAT] Routine sync pulse — local memory ledger checksum verified.",
        meta: { toolName: "SystemHeartbeat", status: "info", context: "local", source: "heartbeat" }
      },
      {
        offsetMs: -200000,
        type: "info",
        message: "Tool 'writeScratchpad' returned: Saved 'security_audit_notes' in 46ms.",
        meta: { toolName: "writeScratchpad", durationMs: 46, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -165000,
        type: "tool",
        message: "☁️ [RED CELESTIAL] Ejecutando 'BrowserAgent.fetch_cve' - Completado en 640ms.",
        meta: { toolName: "BrowserAgent.fetch_cve", durationMs: 640, status: "success", context: "remote", source: "sample_seed" }
      },
      {
        offsetMs: -130000,
        type: "error",
        message: "Tool 'readScratchpad' failed: Scratchpad 'missing_ledger' not found (29ms).",
        meta: { toolName: "readScratchpad", durationMs: 29, status: "error", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -95000,
        type: "tool",
        message: "🔒 [SANTUARIO LOCAL] Ejecutando 'DatabaseAgent.vector_index' - Completado en 185ms.",
        meta: { toolName: "DatabaseAgent.vector_index", durationMs: 185, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -60000,
        type: "tool",
        message: "🔒 [SANTUARIO LOCAL] Ejecutando 'DesktopAgent.fs_verify' - Completado en 128ms.",
        meta: { toolName: "DesktopAgent.fs_verify", durationMs: 128, status: "success", context: "local", source: "sample_seed" }
      },
      {
        offsetMs: -35000,
        type: "error",
        message: "🚫 [VETO DE POLÍTICA] Ejecutando 'DesktopAgent.rm_rf' - Veto preventivo de integridad (11ms).",
        meta: { toolName: "DesktopAgent.rm_rf", durationMs: 11, status: "blocked", context: "blocked", source: "sample_seed" }
      },
      {
        offsetMs: -15000,
        type: "planner",
        message: "Veredicto completado con esplendor en 485ms.",
        meta: { toolName: "OraclePlanner", durationMs: 485, status: "success", context: "remote", source: "sample_seed" }
      }
    ];

    for (const ev of sampleEvents) {
      const eventMs = now + ev.offsetMs;
      const ts = new Date(eventMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      await dbService.addAgentLog(ev.type, ev.message, ev.meta, ts, eventMs);
    }

    const updatedLogs = await dbService.getAgentLogs();
    res.json({ success: true, count: updatedLogs.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

}
