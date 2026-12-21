import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { generateWebPlan, buildSystemPrompt, type RawPlanStep } from "./llmPlanner";
import type { ToolManifest } from "./orbiter_kernel";

function makeTool(over: Partial<ToolManifest> = {}): ToolManifest {
  return {
    id: over.id ?? "CAP-001",
    name: over.name ?? "calculateExpression",
    domain: over.domain ?? "desktop",
    execution: over.execution ?? "local",
    risk: over.risk ?? "low",
    sensitivity: over.sensitivity ?? "INTERNAL",
    description: over.description ?? "Evalúa expresiones matemáticas.",
    inputSchema: over.inputSchema ?? {
      type: "object",
      properties: { expression: { type: "string" } },
      required: ["expression"],
    },
    outputSchema: over.outputSchema ?? { type: "object", properties: {} },
    handler: over.handler ?? (async () => ({ success: true })),
  };
}

const tools = [makeTool({ name: "calculateExpression" }), makeTool({ name: "writeScratchpad" })];

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
  delete process.env.LLM_PROVIDER;
  delete process.env.LLM_BASE_URL;
});

describe("generateWebPlan (Fase 1 — planner real sobre el catálogo web)", () => {
  it("sin LLM configurado → fallback del Mission Compiler, steps validados", async () => {
    const fb: RawPlanStep[] = [
      { tool: "calculateExpression", input: { expression: "2+2" }, reason: "calcular" },
    ];
    const result = await generateWebPlan("calculá 2+2", "sess-web", tools, () => fb);
    expect(result.source).toBe("fallback");
    expect(result.provider).toBe("heuristic");
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].capabilityName).toBe("calculateExpression");
    expect(result.error).toBeUndefined();
  });

  it("sin LLM y sin fallback compilable → steps vacíos con error explícito", async () => {
    const result = await generateWebPlan("vestir al orbe de púrpura", "sess-web", tools, () => null);
    expect(result.source).toBe("fallback");
    expect(result.steps).toHaveLength(0);
    expect(result.error).toMatch(/no es compilable/i);
  });

  it("el fallback con tools fuera del catálogo se descarta (no se ejecutan inventos)", async () => {
    const fb: RawPlanStep[] = [
      { tool: "runLocalCommand", input: { command: "rm -rf /" }, reason: "malicia" },
    ];
    const result = await generateWebPlan("algo", "sess-web", tools, () => fb);
    expect(result.steps).toHaveLength(0);
    expect(result.error).toMatch(/catálogo web/i);
  });

  it("con GEMINI_API_KEY y fetch mockeado → source llm con pasos del function-call", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const geminiResponse = {
      candidates: [
        {
          content: {
            parts: [
              {
                functionCall: {
                  name: "plan_execution",
                  args: {
                    steps: [
                      { tool: "calculateExpression", input: { expression: "21*7" }, reason: "calcular" },
                      { tool: "writeScratchpad", input: { title: "acta", content: "147" }, reason: "anotar" },
                    ],
                  },
                },
              },
            ],
          },
        },
      ],
    };
    const fetchMock = vi.fn(async (url: any) =>
      new Response(JSON.stringify(geminiResponse), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateWebPlan("calculá 21*7 y anotalo", "sess-web", tools, () => null);
    expect(result.source).toBe("llm");
    expect(result.provider).toBe("gemini");
    expect(result.steps).toHaveLength(2);
    expect(result.steps[0].capabilityName).toBe("calculateExpression");
    // La URL NO lleva la API key en query string (hardening 2026-12-21).
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).not.toContain("test-key");
    expect(calledUrl).toContain("generateContent");
  });

  it("buildSystemPrompt incluye el catálogo y prohíbe inventar tools", () => {
    const prompt = buildSystemPrompt(tools);
    expect(prompt).toContain("calculateExpression");
    expect(prompt).toContain("writeScratchpad");
    expect(prompt).toContain("Do not invent tool names");
  });
});
