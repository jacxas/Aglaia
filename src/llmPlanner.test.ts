import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import {
  generateLlmPlan,
  validatePlanSteps,
  buildSystemPrompt,
  type RawPlanStep,
} from "./llmPlanner";
import type { DesktopAgent, ReasonerStep, ToolManifest } from "./orbiter_kernel";

// ---------------------------------------------------------------------------
// Helpers — minimal DesktopAgent stub with the only methods the planner uses.
// ---------------------------------------------------------------------------

function makeTool(over: Partial<ToolManifest> = {}): ToolManifest {
  return {
    id: over.id ?? 'CAP-001',
    name: over.name ?? 'desktop.fs.read',
    domain: over.domain ?? 'desktop',
    execution: over.execution ?? 'local',
    risk: over.risk ?? 'low',
    sensitivity: over.sensitivity ?? 'PRIVATE',
    description: over.description ?? 'Lee un archivo del workspace.',
    inputSchema: over.inputSchema ?? {
      type: 'object',
      properties: { filePath: { type: 'string' } },
      required: ['filePath'],
    },
    outputSchema: over.outputSchema ?? { type: 'object', properties: {} },
    handler: over.handler ?? (async () => ({ success: true })),
  };
}

function makeDesktopAgent(tools: ToolManifest[]): DesktopAgent {
  return {
    listTools: () => tools,
    getTool: (name: string) => tools.find((t) => t.name === name),
    register: () => {},
  } as unknown as DesktopAgent;
}

function heuristicFallback(goal: string, _sessionId: string): ReasonerStep[] {
  return [{
    id: `heuristic-${Date.now()}`,
    capabilityName: 'desktop.fs.read',
    input: { filePath: './package.json' },
    status: 'pending',
    correlationId: 'corr-heuristic',
  }];
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("llmPlanner.validatePlanSteps", () => {
  const tools = [makeTool({ name: 'desktop.fs.read' }), makeTool({ name: 'desktop.terminal.execute' })];

  it("acepta un plan válido con tools conocidas", () => {
    const raw: RawPlanStep[] = [
      { tool: 'desktop.fs.read', input: { filePath: './README.md' }, reason: 'leer README' },
      { tool: 'desktop.terminal.execute', input: { command: 'npm test' }, reason: 'correr tests' },
    ];
    const steps = validatePlanSteps(raw, tools, 'sess-1');
    expect(steps).not.toBeNull();
    expect(steps!.length).toBe(2);
    expect(steps![0].capabilityName).toBe('desktop.fs.read');
    expect(steps![0].status).toBe('pending');
    expect(steps![0].correlationId).toContain('corr-llm-sess-1');
  });

  it("rechaza tools que no están en el catálogo", () => {
    const raw: RawPlanStep[] = [
      { tool: 'desktop.fs.read', input: {}, reason: 'ok' },
      { tool: 'desktop.totally.fake', input: {}, reason: 'malicious' },
    ];
    expect(validatePlanSteps(raw, tools, 'sess-1')).toBeNull();
  });

  it("rechaza input que no es objeto (array)", () => {
    const raw: RawPlanStep[] = [
      { tool: 'desktop.fs.read', input: ['no', 'es', 'objeto'], reason: 'mal' },
    ];
    expect(validatePlanSteps(raw, tools, 'sess-1')).toBeNull();
  });

  it("rechaza input que no es objeto (null)", () => {
    const raw: RawPlanStep[] = [
      { tool: 'desktop.fs.read', input: null as any, reason: 'mal' },
    ];
    expect(validatePlanSteps(raw, tools, 'sess-1')).toBeNull();
  });

  it("rechaza plan vacío", () => {
    expect(validatePlanSteps([], tools, 'sess-1')).toBeNull();
  });

  it("asigna correlationId y ids únicos", () => {
    const raw: RawPlanStep[] = [
      { tool: 'desktop.fs.read', input: {}, reason: 'a' },
      { tool: 'desktop.fs.read', input: {}, reason: 'b' },
    ];
    const steps = validatePlanSteps(raw, tools, 'sess-X')!;
    expect(steps[0].id).not.toBe(steps[1].id);
    expect(steps[0].correlationId).toBe(steps[1].correlationId);
    expect(steps[0].correlationId).toContain('corr-llm-sess-X');
  });
});

describe("llmPlanner.buildSystemPrompt", () => {
  it("incluye el nombre y la descripción de cada tool en el catálogo", () => {
    const tools = [
      makeTool({ name: 'desktop.fs.read', description: 'Lee archivos.' }),
      makeTool({ name: 'desktop.terminal.execute', description: 'Ejecuta comandos.' }),
    ];
    const prompt = buildSystemPrompt(tools);
    expect(prompt).toContain('desktop.fs.read');
    expect(prompt).toContain('Lee archivos.');
    expect(prompt).toContain('desktop.terminal.execute');
    expect(prompt).toContain('Ejecuta comandos.');
    expect(prompt).toContain('plan_execution');
  });
});

describe("generateLlmPlan — fallback behavior", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalProvider = process.env.LLM_PROVIDER;
  const originalBaseUrl = process.env.LLM_BASE_URL;
  const originalLlmApiKey = process.env.LLM_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_BASE_URL;
    delete process.env.LLM_API_KEY;
  });

  afterEach(() => {
    if (originalGeminiKey !== undefined) process.env.GEMINI_API_KEY = originalGeminiKey;
    else delete process.env.GEMINI_API_KEY;
    if (originalProvider !== undefined) process.env.LLM_PROVIDER = originalProvider;
    else delete process.env.LLM_PROVIDER;
    if (originalBaseUrl !== undefined) process.env.LLM_BASE_URL = originalBaseUrl;
    else delete process.env.LLM_BASE_URL;
    if (originalLlmApiKey !== undefined) process.env.LLM_API_KEY = originalLlmApiKey;
    else delete process.env.LLM_API_KEY;
    vi.restoreAllMocks();
  });

  it("cae al fallback heurístico cuando no hay LLM configurado", async () => {
    const agent = makeDesktopAgent([makeTool()]);
    const result = await generateLlmPlan('test goal', 'sess-1', agent, heuristicFallback);
    expect(result.source).toBe('fallback');
    expect(result.provider).toBe('heuristic');
    expect(result.steps.length).toBeGreaterThan(0);
    expect(result.steps[0].capabilityName).toBe('desktop.fs.read');
  });

  it("cae al fallback heurístico cuando la llamada Gemini falla (fetch mocked)", async () => {
    process.env.GEMINI_API_KEY = 'fake-key-for-test';
    const agent = makeDesktopAgent([makeTool()]);

    // Mock global fetch to simulate a Gemini API failure.
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"error":"rate limited"}', { status: 429 })
    );

    const result = await generateLlmPlan('test goal', 'sess-1', agent, heuristicFallback);
    expect(result.source).toBe('fallback');
    expect(result.provider).toBe('heuristic');
    expect(result.error).toMatch(/Gemini generateContent error 429/);
    expect(fetchSpy).toHaveBeenCalled();
  });
});
