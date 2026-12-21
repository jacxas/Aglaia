export type LlmProviderType = "gemini" | "openai-compatible";

export interface LlmStatus {
  provider: LlmProviderType;
  model: string;
  baseUrl?: string;
  configured: boolean;
}

export interface OpenAIToolDeclaration {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, any>;
  };
}

export interface OpenAIMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: {
      name: string;
      arguments: string;
    };
  }>;
  tool_call_id?: string;
  name?: string;
}

export function getLlmStatus(): LlmStatus {
  const explicitProvider = process.env.LLM_PROVIDER?.toLowerCase();
  const hasBaseUrl = Boolean(process.env.LLM_BASE_URL?.trim());

  if (explicitProvider === "openai-compatible" || (!explicitProvider && hasBaseUrl && !process.env.GEMINI_API_KEY)) {
    const baseUrl = (process.env.LLM_BASE_URL || "http://localhost:11434/v1").replace(/\/+$/, "");
    const model = process.env.LLM_MODEL || "dolphin-llama3";
    return {
      provider: "openai-compatible",
      model,
      baseUrl,
      configured: Boolean(baseUrl && model),
    };
  }

  return {
    provider: "gemini",
    model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
    configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

export async function callOpenAICompatibleChat(params: {
  messages: OpenAIMessage[];
  tools?: OpenAIToolDeclaration[];
  temperature?: number;
}): Promise<{
  content: string;
  toolCalls: Array<{ id: string; name: string; args: Record<string, any> }>;
  rawMessage: OpenAIMessage;
}> {
  const status = getLlmStatus();
  const baseUrl = (status.baseUrl || "http://localhost:11434/v1").replace(/\/+$/, "");
  const apiKey = process.env.LLM_API_KEY || "not-needed";

  const body: Record<string, any> = {
    model: status.model,
    messages: params.messages,
    temperature: params.temperature ?? 0.7,
  };

  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
    body.tool_choice = "auto";
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`OpenAI-compatible API error (${response.status}): ${errText}`);
  }

  const data: any = await response.json();
  const choice = data?.choices?.[0];
  const message = choice?.message || { role: "assistant", content: "" };

  const toolCalls = Array.isArray(message.tool_calls)
    ? message.tool_calls.map((tc: any, idx: number) => {
        let parsedArgs: Record<string, any> = {};
        try {
          parsedArgs =
            typeof tc.function?.arguments === "string"
              ? JSON.parse(tc.function.arguments || "{}")
              : tc.function?.arguments || {};
        } catch {
          parsedArgs = {};
        }
        return {
          id: tc.id || `call_${Date.now()}_${idx}`,
          name: tc.function?.name || "unknown",
          args: parsedArgs,
        };
      })
    : [];

  return {
    content: typeof message.content === "string" ? message.content : "",
    toolCalls,
    rawMessage: message,
  };
}

// ---------------------------------------------------------------------------
// Gemini nativo para TEXTO plano (healers y consumidores simples).
// Fase 3: los healers solo implementaban el camino openai-compatible — con
// GEMINI_API_KEY configurada devolvían "No hay proveedor LLM configurado".
// ---------------------------------------------------------------------------

export async function callGeminiText(params: {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  model?: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY no configurada.");
  const model = params.model || getLlmStatus().model || "gemini-4-hydrogen";

  const body: Record<string, any> = {
    contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
    generationConfig: { temperature: params.temperature ?? 0.3 },
  };
  if (params.systemPrompt) {
    body.systemInstruction = { parts: [{ text: params.systemPrompt }] };
  }

  // Hardening: la API key viaja por header (x-goog-api-key), nunca en la URL.
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini generateContent error ${res.status}: ${errText}`);
  }

  const data: any = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p: any) => (typeof p?.text === "string" ? p.text : "")).join("");
  if (!text) throw new Error("Gemini no devolvió texto.");
  return text;
}

/** Router único de texto por proveedor activo (Gemini real u openai-compatible). */
export async function callLlmText(params: {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
}): Promise<{ text: string; provider: "gemini" | "openai-compatible" }> {
  const status = getLlmStatus();
  if (!status.configured) {
    throw new Error("No hay proveedor LLM configurado (GEMINI_API_KEY o LLM_BASE_URL).");
  }
  if (status.provider === "gemini") {
    return { text: await callGeminiText(params), provider: "gemini" };
  }
  const result = await callOpenAICompatibleChat({
    messages: [
      ...(params.systemPrompt ? [{ role: "system" as const, content: params.systemPrompt }] : []),
      { role: "user" as const, content: params.userPrompt },
    ],
    temperature: params.temperature,
  });
  return { text: result.content, provider: "openai-compatible" };
}
