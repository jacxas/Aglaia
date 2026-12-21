/**
 * Cola de tareas: ejecución unitaria de tools vía /api/tools/execute.
 * Cada llamada pasa por el kernel guard (Policy → Trust/Permission → Redaction).
 */
import express from "express";
import { guardToolCall } from "../../kernel/guard";
import { sendTelegramConfirmation } from "../../telegramBridge";
import { dbService } from "../../db";

export interface TaskQueueDeps {
  toolsRateLimit: express.RequestHandler;
  executeWebTool: (toolName: string, args: Record<string, unknown>) => Promise<unknown>;
}

export function registerTaskQueueRoutes(app: express.Express, deps: TaskQueueDeps): void {
  const { toolsRateLimit, executeWebTool } = deps;
const SENSITIVE_TOOLS = new Set(["writeScratchpad", "compactDatabase"]);

// Execute a single queued Agent Tool Call from the Task Queue panel
app.post("/api/tools/execute", toolsRateLimit, async (req, res) => {
  const { toolName, args = {}, priority = "normal", workflowName = "Task Queue", chatId } = req.body || {};
  if (!toolName || typeof toolName !== "string") {
    return res.status(400).json({ error: "toolName is required." });
  }

  const startedAt = Date.now();

  // ─── KERNEL GUARD: Policy → Trust/Permission → (Redaction in-place de args) ───
  const kernelGate = await guardToolCall(toolName, args, { source: "task_queue" });
  if (!kernelGate.allowed) {
    return res.status(403).json({
      success: false,
      toolName,
      durationMs: Math.max(1, Date.now() - startedAt),
      error: `🛡️ Kernel bloqueó '${toolName}': ${kernelGate.reason}`,
    });
  }

  // Confirmación interactivas por Telegram para herramientas sensibles
  if (chatId && SENSITIVE_TOOLS.has(toolName)) {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token) {
      const reason = `Ejecutar herramienta sensible '${toolName}' con argumentos: ${JSON.stringify(args ?? {})}`;
      const approved = await sendTelegramConfirmation(token, chatId, toolName, reason);
      if (!approved) {
        await dbService.addAgentLog("error", `[QUEUE · ${String(priority).toUpperCase()}] '${workflowName}' denied by Telegram for '${toolName}'`, {
          toolName,
          durationMs: Math.max(1, Date.now() - startedAt),
          status: "blocked",
          context: "local",
          source: "task_queue",
        });
        return res.status(403).json({
          success: false,
          toolName,
          durationMs: Math.max(1, Date.now() - startedAt),
          error: "Denegado por confirmación de Telegram",
        });
      }
    }
  }
  try {
    const result: any = await executeWebTool(toolName, args);

    const durationMs = Math.max(1, Date.now() - startedAt);
    const hasResultError = Boolean(result && typeof result === "object" && "error" in result);

    await dbService.addAgentLog(
      hasResultError ? "error" : "tool",
      `[QUEUE · ${String(priority).toUpperCase()}] '${workflowName}' executed '${toolName}' in ${durationMs}ms.`,
      {
        toolName,
        durationMs,
        status: hasResultError ? "error" : "success",
        context: "local",
        source: "task_queue",
      }
    );

    if (hasResultError) {
      return res.status(422).json({
        success: false,
        toolName,
        durationMs,
        error: result.error,
        result,
      });
    }

    res.json({
      success: true,
      toolName,
      durationMs,
      result,
    });
  } catch (err: any) {
    const durationMs = Math.max(1, Date.now() - startedAt);
    const errMsg = err?.message || "Queued tool execution failed.";
    await dbService.addAgentLog(
      "error",
      `[QUEUE · ${String(priority).toUpperCase()}] '${workflowName}' failed on '${toolName}' (${durationMs}ms): ${errMsg}`,
      {
        toolName,
        durationMs,
        status: "error",
        context: "local",
        source: "task_queue",
      }
    );
    res.status(500).json({
      success: false,
      toolName,
      durationMs,
      error: errMsg,
    });
  }
});

}
