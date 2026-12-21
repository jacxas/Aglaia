/**
 * Implementaciones reales de las tools web (calculateExpression, scratchpads,
 * getSystemInfo...). Las consume executeWebTool (server.ts) — el dispatcher
 * único usado por /api/tools/execute, el loop de chat y el Mission Runner.
 */
import { dbService } from "../db";

// Real Tool Implementation Logic
export const getSystemInfo = async () => {
  const os = process.platform;
  const memoryUsage = process.memoryUsage();
  const freeMem = Math.round(memoryUsage.heapUsed / 1024 / 1024);
  const totalMem = Math.round(memoryUsage.heapTotal / 1024 / 1024);
  
  const scratchpads = await dbService.getScratchpads();
  const logsCount = (await dbService.getAgentLogs()).length;

  return {
    os: os === 'win32' ? 'Windows' : os === 'darwin' ? 'macOS' : 'Linux / Cloud Run Container',
    nodeVersion: process.version,
    memoryHeapUsed: `${freeMem}MB / ${totalMem}MB`,
    uptimeSeconds: Math.round(process.uptime()),
    database: "SQLite 3 (aglaia_data.db)",
    scratchpadCount: scratchpads.length,
    activeLogsCount: logsCount,
    // Fase 1: métricas REALES. Nada de VRAM/NPU inventadas — si no hay GPU/NPU
    // monitoreable, no se reporta. Integraciones: solo las de verdad configuradas.
    integrations: [
      ...(process.env.TELEGRAM_BOT_TOKEN?.trim() ? ["Telegram"] : []),
      ...(process.env.GEMINI_API_KEY?.trim() ? ["Gemini"] : []),
      ...(process.env.LLM_BASE_URL?.trim() ? ["LLM local"] : []),
    ].join(", ") || "ninguna configurada"
  };
};

export const getEleganceWisdom = () => {
  const thoughts = [
    "La elegancia no es hacerse notar, sino ser recordado.",
    "El deseo humano no se estimula ofreciendo disponibilidad, sino gestionando meticulosamente la escasez.",
    "La sencillez es la sofisticación definitiva, despojada de todo rastro de vulgaridad.",
    "La relevancia de una firma no se encuentra en el volumen de su difusión, sino en la rigidez de su exclusividad.",
    "El esplendor no se expande precipitadamente; se concentra con calma hasta que todo el entorno gravita hacia él.",
    "El silencio es la primera y más sagrada ley de la distinción intelectual."
  ];
  return thoughts[Math.floor(Math.random() * thoughts.length)];
};

export const calculateExpression = (expression: string) => {
  try {
    if (expression.length > 200) {
      return "Error: Expression too long (max 200 characters).";
    }
    if (!/^[0-9+\-*/().\s]+$/.test(expression)) {
      return "Error: Invalid characters in math expression.";
    }
    const result = Function(`"use strict"; return (${expression})`)();
    return `${expression} = ${result}`;
  } catch (err: any) {
    return `Error: Could not calculate. (${err.message || err})`;
  }
};

export const writeScratchpad = async (title: string, content: string) => {
  const sanitizedTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_').toLowerCase();
  await dbService.saveScratchpad(sanitizedTitle, content);
  return { success: true, message: `Successfully saved scratchpad: '${sanitizedTitle}'` };
};

export const readScratchpad = async (title: string) => {
  const sanitizedTitle = title.replace(/[^a-zA-Z0-9_\-]/g, '_').toLowerCase();
  const note = await dbService.getScratchpad(sanitizedTitle);
  if (!note) {
    return { error: `Scratchpad '${sanitizedTitle}' was not found. Try 'listScratchpads' to see existing ones.` };
  }
  return { title: note.title, content: note.content, lastUpdated: note.updated_at };
};

export const listScratchpads = async () => {
  const notes = await dbService.getScratchpads();
  return notes.map(n => ({ title: n.title, lastUpdated: n.updated_at }));
};

