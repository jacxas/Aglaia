/**
 * LLM-based planner for the ReasonerEngine.
 *
 * Replaces the hardcoded `if (goal.includes('auditar')) ... else ...` branch
 * in `ReasonerEngine.generatePlan` with a real function-calling loop:
 *
 *   1. List the tools registered in `DesktopAgent` (id, name, description,
 *      input schema, declared risk).
 *   2. Build a system prompt that explains the workspace, the persona, and
 *      instructs the model to call `plan_execution` with an ordered list of
 *      steps.
 *   3. Invoke the active LLM (Gemini native or OpenAI-compatible) with a
 *      single function declaration.
 *   4. Parse the function call arguments into `ReasonerStep[]`.
 *   5. Validate every step: the tool must exist in the catalog, the input
 *      must be an object, etc. Any invalid step drops the whole plan and
 *      we fall back to the heuristic planner.
 *
 * The heuristic planner in `orbiter_kernel.ReasonerEngine.generatePlan`
 * remains as the always-available fallback for offline / unconfigured mode.
 */
import { getLlmStatus, callOpenAICompatibleChat, type OpenAIToolDeclaration, type OpenAIMessage } from './llmProvider';
import type { DesktopAgent, ReasonerStep, ToolManifest } from './orbiter_kernel';

const PLAN_FUNCTION_NAME = 'plan_execution';

const PLAN_FUNCTION_DECLARATION = {
  name: PLAN_FUNCTION_NAME,
  description:
    'Propose an ordered execution plan for the user goal. Each step MUST reference a tool name that exists in the provided catalog. Keep plans minimal: only include steps that are strictly necessary.',
  parameters: {
    type: 'object',
    properties: {
      steps: {
        type: 'array',
        description: 'Ordered list of execution steps. The first step runs first.',
        items: {
          type: 'object',
          properties: {
            tool: {
              type: 'string',
              description: 'The `name` field of a tool from the catalog (e.g. "desktop.fs.read").',
            },
            input: {
              type: 'object',
              description: 'Arguments for the tool, matching its declared input schema.',
              additionalProperties: true,
            },
            reason: {
              type: 'string',
              description: 'One short sentence explaining why this step is needed.',
            },
          },
          required: ['tool', 'input', 'reason'],
          additionalProperties: false,
        },
      },
    },
    required: ['steps'],
    additionalProperties: false,
  },
};

function buildSystemPrompt(tools: ToolManifest[]): string {
  const catalog = tools
    .map((t) => {
      const inputProps = Object.entries(t.inputSchema?.properties || {})
        .map(([k, v]: [string, any]) => `${k}(${v.type || 'any'})`)
        .join(', ');
      return `- ${t.name} (risk: ${t.risk}, domain: ${t.domain}) — ${t.description} | input: { ${inputProps} }`;
    })
    .join('\n');

  return [
    'You are Aglaia, a sovereign desktop assistant. You plan tasks as ordered sequences of tool calls.',
    'You MUST only use tools that appear in the catalog below. Do not invent tool names.',
    'You MUST keep plans minimal and direct. Prefer 1-3 steps when possible.',
    'You MUST NOT include sensitive data (API keys, passwords) in step inputs.',
    '',
    'Available tools:',
    catalog,
    '',
    'Respond by calling the `plan_execution` function exactly once.',
  ].join('\n');
}

function buildUserPrompt(goal: string, sessionId: string): string {
  return `Goal: ${goal}\nSession: ${sessionId}\nPropose the execution plan.`;
}

interface RawPlanStep {
  tool: string;
  input: Record<string, any>;
  reason: string;
}

function validatePlanSteps(
  rawSteps: RawPlanStep[],
  tools: ToolManifest[],
  sessionId: string
): ReasonerStep[] | null {
  const knownToolNames = new Set(tools.map((t) => t.name));
  const correlationId = `corr-llm-${sessionId}-${Date.now()}`;
  const steps: ReasonerStep[] = [];

  for (let i = 0; i < rawSteps.length; i++) {
    const step = rawSteps[i];
    if (!step || typeof step !== 'object') return null;
    if (typeof step.tool !== 'string' || !knownToolNames.has(step.tool)) return null;
    if (typeof step.input !== 'object' || step.input === null || Array.isArray(step.input)) return null;

    steps.push({
      id: `step-llm-${i}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      capabilityName: step.tool,
      input: step.input,
      status: 'pending',
      correlationId,
      observation: undefined,
    });
  }

  return steps.length > 0 ? steps : null;
}

// ---------------------------------------------------------------------------
// Gemini native function calling (raw REST, no SDK dependency drift)
// ---------------------------------------------------------------------------

async function planWithGemini(
  goal: string,
  sessionId: string,
  tools: ToolManifest[]
): Promise<ReasonerStep[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const status = getLlmStatus();
  const model = status.model || 'gemini-1.5-flash';

  const systemPrompt = buildSystemPrompt(tools);
  const userPrompt = buildUserPrompt(goal, sessionId);

  // Hardening 2026-12-21: la API key viaja por header (x-goog-api-key) en vez
  // de query string `?key=…` para que no acabe en logs de proxies/APM.
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [
        { role: 'user', parts: [{ text: userPrompt }] },
      ],
      tools: [{ functionDeclarations: [PLAN_FUNCTION_DECLARATION] }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig: { temperature: 0.2 },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini generateContent error ${res.status}: ${errText}`);
  }

  const data: any = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    if (part?.functionCall?.name === PLAN_FUNCTION_NAME) {
      const rawSteps: RawPlanStep[] = Array.isArray(part.functionCall.args?.steps)
        ? part.functionCall.args.steps
        : [];
      return validatePlanSteps(rawSteps, tools, sessionId);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// OpenAI-compatible function calling (Ollama, LM Studio, vLLM, OpenAI, ...)
// ---------------------------------------------------------------------------

async function planWithOpenAICompatible(
  goal: string,
  sessionId: string,
  tools: ToolManifest[]
): Promise<ReasonerStep[] | null> {
  const status = getLlmStatus();
  if (!status.configured) return null;

  const systemPrompt = buildSystemPrompt(tools);
  const userPrompt = buildUserPrompt(goal, sessionId);

  const messages: OpenAIMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const toolDecl: OpenAIToolDeclaration = {
    type: 'function',
    function: PLAN_FUNCTION_DECLARATION,
  };

  const result = await callOpenAICompatibleChat({ messages, tools: [toolDecl], temperature: 0.2 });

  for (const call of result.toolCalls) {
    if (call.name === PLAN_FUNCTION_NAME) {
      const rawSteps: RawPlanStep[] = Array.isArray(call.args?.steps) ? call.args.steps : [];
      return validatePlanSteps(rawSteps, tools, sessionId);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface LlmPlanResult {
  steps: ReasonerStep[];
  source: 'llm' | 'fallback';
  provider: 'gemini' | 'openai-compatible' | 'heuristic';
  error?: string;
}

/**
 * Generates an execution plan for `goal` using the active LLM provider.
 *
 * Falls back to `heuristicFallback` (provided by the caller, typically
 * `ReasonerEngine.generatePlan`) when:
 *   - No LLM is configured.
 *   - The LLM call fails (network error, rate limit, malformed response).
 *   - The LLM returns an invalid plan (unknown tools, missing fields).
 *
 * This guarantees the ReasonerEngine always has a usable plan, even offline.
 */
export async function generateLlmPlan(
  goal: string,
  sessionId: string,
  desktopAgent: DesktopAgent,
  heuristicFallback: (goal: string, sessionId: string) => ReasonerStep[]
): Promise<LlmPlanResult> {
  const tools = desktopAgent.listTools();
  const status = getLlmStatus();

  if (!status.configured) {
    return {
      steps: heuristicFallback(goal, sessionId),
      source: 'fallback',
      provider: 'heuristic',
    };
  }

  try {
    const plan =
      status.provider === 'gemini'
        ? await planWithGemini(goal, sessionId, tools)
        : await planWithOpenAICompatible(goal, sessionId, tools);

    if (plan && plan.length > 0) {
      return { steps: plan, source: 'llm', provider: status.provider };
    }

    // LLM returned no usable plan; fall back.
    return {
      steps: heuristicFallback(goal, sessionId),
      source: 'fallback',
      provider: 'heuristic',
      error: 'LLM returned no valid plan_execution call',
    };
  } catch (err: any) {
    return {
      steps: heuristicFallback(goal, sessionId),
      source: 'fallback',
      provider: 'heuristic',
      error: err?.message || String(err),
    };
  }
}

/**
 * Fase 1 — planificador sobre el catálogo WEB real.
 *
 * Igual bucle function-calling que `generateLlmPlan`, pero sin `DesktopAgent`:
 * las tools vienen del Tool Registry V2 del servidor (solo las que el dispatcher
 * web ejecuta de verdad) y el fallback lo provee el Mission Compiler.
 */
export async function generateWebPlan(
  goal: string,
  sessionId: string,
  tools: ToolManifest[],
  heuristicFallback: (goal: string) => RawPlanStep[] | null
): Promise<LlmPlanResult> {
  const status = getLlmStatus();

  const fallbackResult = (error?: string): LlmPlanResult => {
    const fb = heuristicFallback(goal);
    if (!fb || fb.length === 0) {
      return { steps: [], source: 'fallback', provider: 'heuristic', error: error || 'Sin LLM configurado y el goal no es compilable por el Mission Compiler.' };
    }
    const steps = validatePlanSteps(fb, tools, sessionId);
    return {
      steps: steps ?? [],
      source: 'fallback',
      provider: 'heuristic',
      error: steps ? error : (error || 'El fallback produjo pasos con tools fuera del catálogo web.'),
    };
  };

  if (!status.configured) {
    return fallbackResult();
  }

  try {
    const plan =
      status.provider === 'gemini'
        ? await planWithGemini(goal, sessionId, tools)
        : await planWithOpenAICompatible(goal, sessionId, tools);

    if (plan && plan.length > 0) {
      return { steps: plan, source: 'llm', provider: status.provider };
    }
    return fallbackResult('LLM returned no valid plan_execution call');
  } catch (err: any) {
    return fallbackResult(err?.message || String(err));
  }
}

// Re-exported for tests and the UI's planner panel.
export { PLAN_FUNCTION_DECLARATION, buildSystemPrompt, validatePlanSteps };
export type { RawPlanStep };
