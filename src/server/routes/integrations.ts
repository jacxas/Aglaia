/**
 * Integraciones: estado LLM/Telegram, modelos locales (manifest/download) y
 * engine local (start/autostart/stop), y TTS (/api/speak).
 */
import express from "express";
import path from "path";
import type { GoogleGenAI } from "@google/genai";
import { getLlmStatus } from "../../llmProvider";
import { getTelegramStatus } from "../../telegramBridge";
import { fetchManifest, listCachedModels, downloadWithResume, assertModelPathInModelsDir } from "../../modelLoader";
import { localEngine } from "../../engineManager";

export interface IntegrationsDeps {
  speakRateLimit: express.RequestHandler;
  getAI: () => GoogleGenAI;
}

export function registerIntegrationsRoutes(app: express.Express, deps: IntegrationsDeps): void {
  const { speakRateLimit, getAI } = deps;
app.get("/api/llm/status", (_req, res) => {
  res.json(getLlmStatus());
});

app.get("/api/telegram/status", (_req, res) => {
  res.json(getTelegramStatus());
});

app.get("/api/models/cache", (_req, res) => {
  try {
    res.json({ models: listCachedModels() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to list cached models" });
  }
});

app.get("/api/models/manifest", async (req, res) => {
  try {
    const manifestUrl = typeof req.query.url === "string" ? req.query.url : undefined;
    const manifest = await fetchManifest(manifestUrl);
    res.json(manifest);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to fetch manifest" });
  }
});

app.post("/api/models/download", async (req, res) => {
  const { url, filename, sha256 } = req.body || {};
  if (!url || !filename) {
    return res.status(400).json({ error: "Both 'url' and 'filename' are required." });
  }
  try {
    const result = await downloadWithResume({
      url,
      filename,
      expectedSha256: sha256,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Model download failed" });
  }
});

app.get("/api/engine/status", (_req, res) => {
  res.json(localEngine.getStatus());
});

app.post("/api/engine/start", async (req, res) => {
  const { modelPath, loraPath } = req.body || {};
  if (!modelPath) {
    return res.status(400).json({ error: "'modelPath' is required." });
  }
  try {
    // Hardening 2026-12-21: solo archivos dentro del directorio de modelos
    // (antes se aceptaba cualquier ruta del disco con fs.existsSync).
    const safeModelPath = assertModelPathInModelsDir(String(modelPath));
    const safeLoraPath = loraPath ? assertModelPathInModelsDir(String(loraPath), "loraPath") : undefined;
    const baseUrl = await localEngine.start(safeModelPath, safeLoraPath);
    process.env.LLM_PROVIDER = "openai-compatible";
    process.env.LLM_BASE_URL = baseUrl;
    res.json({ ok: true, baseUrl, status: localEngine.getStatus() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to start local engine" });
  }
});

app.post("/api/engine/autostart", async (req, res) => {
  const { manifestUrl } = req.body || {};
  try {
    const manifest = await fetchManifest(manifestUrl);
    const modelEntry = manifest.base_model;
    if (!modelEntry?.url) {
      return res.status(400).json({ error: "El manifest no define un 'base_model' con URL." });
    }

    const result = await downloadWithResume({
      url: modelEntry.url,
      filename: modelEntry.filename || path.basename(modelEntry.url),
      expectedSha256: modelEntry.sha256 || undefined,
    });

    const baseUrl = await localEngine.start(result.filePath);
    process.env.LLM_PROVIDER = "openai-compatible";
    process.env.LLM_BASE_URL = baseUrl;
    process.env.LLM_MODEL = modelEntry.filename || "local-model";

    res.json({
      ok: true,
      baseUrl,
      modelPath: result.filePath,
      cached: result.cached,
      sha256: result.sha256,
      status: localEngine.getStatus(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Autostart del engine local falló" });
  }
});

app.post("/api/engine/stop", async (_req, res) => {
  await localEngine.stop();
  res.json({ ok: true, status: localEngine.getStatus() });
});


// Text-to-Speech Endpoint using gemini-3.1-flash-tts-preview
app.post("/api/speak", speakRateLimit, async (req, res) => {
  const { text, voice = "Kore" } = req.body;
  if (!text) {
    return res.status(400).json({ error: "Text is required to generate speech." });
  }

  try {
    const response = await getAI().models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [{ parts: [{ text: `Say in a slow, calm, majestic, aristocratic, and formal inflection: ${text}` }] }],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      res.json({ audio: base64Audio });
    } else {
      res.status(500).json({ error: "No audio stream returned from Gemini TTS." });
    }
  } catch (err: any) {
    console.error("🦞 TTS Error:", err);
    res.status(500).json({ error: err.message || "Failed to generate speech." });
  }
});

}
