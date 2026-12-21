import { describe, it, expect, afterEach, vi } from "vitest";
import { callLlmText, callGeminiText } from "./llmProvider";
import { scanAndDiagnose } from "./autoHeal";
import { dbService } from "./db";

/**
 * Fase 3 — healers operativos con Gemini real.
 *
 * Antes: los 3 healers solo implementaban el camino openai-compatible; con
 * GEMINI_API_KEY configurada devolvían "No hay proveedor LLM configurado".
 * Ahora: router único callLlmText → Gemini real (REST) u openai-compatible.
 */

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
  delete process.env.LLM_PROVIDER;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
});

function geminiResponse(text: string) {
  return {
    candidates: [{ content: { parts: [{ text }] } }],
  };
}

describe("callLlmText — router por proveedor activo", () => {
  it("routea a Gemini real cuando hay GEMINI_API_KEY (key por header, no en la URL)", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fetchMock = vi.fn(async (_url: any, init: any) =>
      new Response(JSON.stringify(geminiResponse("texto del oráculo")), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await callLlmText({ systemPrompt: "SISTEMA", userPrompt: "USUARIO" });

    expect(result.provider).toBe("gemini");
    expect(result.text).toBe("texto del oráculo");
    const url = String(fetchMock.mock.calls[0][0]);
    const init = fetchMock.mock.calls[0][1];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).not.toContain("test-key"); // hardening: key nunca en la URL
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body);
    expect(body.systemInstruction.parts[0].text).toBe("SISTEMA");
    expect(body.contents[0].parts[0].text).toBe("USUARIO");
  });

  it("routea a openai-compatible cuando hay LLM_BASE_URL sin GEMINI", async () => {
    process.env.LLM_BASE_URL = "http://localhost:11434/v1";
    process.env.LLM_MODEL = "test-model";
    const fetchMock = vi.fn(async (_url: any, init: any) =>
      new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "texto local" } }],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await callLlmText({ systemPrompt: "S", userPrompt: "U", temperature: 0.2 });

    expect(result.provider).toBe("openai-compatible");
    expect(result.text).toBe("texto local");
    expect(String(fetchMock.mock.calls[0][0])).toContain("/chat/completions");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.model).toBe("test-model");
    expect(body.messages[0].role).toBe("system");
  });

  it("lanza error claro sin ningún proveedor configurado", async () => {
    await expect(callLlmText({ userPrompt: "x" })).rejects.toThrow(/No hay proveedor LLM configurado/);
  });

  it("callGeminiText propaga el error HTTP del proveedor (fail-closed)", async () => {
    process.env.GEMINI_API_KEY = "bad-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: any, _init: any) => new Response("API key not valid", { status: 400 }))
    );
    await expect(callGeminiText({ userPrompt: "x" })).rejects.toThrow(/Gemini generateContent error 400/);
  });
});

describe("autoHeal.scanAndDiagnose — camino Gemini de punta a punta", () => {
  it("diagnostica errores recurrentes con el LLM Gemini real (fetch mockeado)", async () => {
    // Sembrar 3 logs de error con el MISMO mensaje (RECURRENCE_THRESHOLD = 2).
    for (let i = 0; i < 3; i++) {
      await dbService.addAgentLog("error", "TypeError: cannot read property material of undefined", {
        toolName: "testSeed", status: "error", source: "test",
      });
    }

    process.env.GEMINI_API_KEY = "test-key";
    const fetchMock = vi.fn(async (_url: any, init: any) =>
      new Response(
        JSON.stringify(
          geminiResponse(
            "DIAGNÓSTICO: acceso a una propiedad inexistente del orbe por falta de guard clause.\nACCIONES: NINGUNA\nRAZÓN: requiere parche de código, no acción operativa"
          )
        ),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const diagnoses = await scanAndDiagnose();
    const match = diagnoses.find((d) => d.errorPattern.includes("material of undefined"));
    expect(match).toBeDefined();
    expect(match!.llmReasoning).toContain("guard clause");
    // El diagnóstico salió por el camino Gemini real:
    expect(String(fetchMock.mock.calls[0][0])).toContain("generativelanguage.googleapis.com");

    // Limpieza: no dejar la semilla en la BD compartida de los tests.
    await dbService.clearAgentLogs();
  });
});
