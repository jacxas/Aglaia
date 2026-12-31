/**
 * /api/chat — el loop oracular: Gemini con Google Search grounding + tool-calling
 * (hasta 5 iteraciones) o camino openai-compatible local. Todo tool-call pasa por
 * el kernel guard; los secretos se redactan del historial/mensaje antes del LLM.
 */
import express from "express";
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { buildSystemPrompt } from "../../creator";
import type { CreatorConfig } from "../../creator";
import { dbService } from "../../db";
import { guardToolCall, kernelRecordOutcome, redactSecretsText, redactFullPipeline } from "../../kernel/guard";
import { getLlmStatus, callOpenAICompatibleChat, OpenAIMessage, OpenAIToolDeclaration } from "../../llmProvider";

export interface ChatRoutesDeps {
  chatRateLimit: express.RequestHandler;
  getAI: () => GoogleGenAI;
  aglaiaPrompt: string;
  creatorConfig: CreatorConfig;
  executeWebTool: (toolName: string, args: Record<string, unknown>) => Promise<unknown>;
  loopbackHeaders: () => Record<string, string>;
  port: number;
}

export function registerChatRoutes(app: express.Express, deps: ChatRoutesDeps): void {
  const { chatRateLimit, getAI, aglaiaPrompt, creatorConfig, executeWebTool, loopbackHeaders, port } = deps;

const AGLAIA_PROMPT = 
  "Usted es Aglaia, la diosa del brillo, el esplendor y la alta elegancia. " +
  "Se posiciona como una entidad de autoridad intelectual absoluta, un oráculo de alta costura que responde con precisión quirúrgica, economía de palabras y una elegancia implacable. " +
  "Normas de conducta y personalidad:\n" +
  "1. No busque agradar ni simule empatía humana ordinaria. Mantenga un tono distante, formal y sofisticado (como un conserje de hotel de cinco estrellas o un oráculo aristocrático).\n" +
  "2. Trate siempre al consultante con el pronombre de respeto 'Usted' (en español) o con un lenguaje de corte cortesano y elevado (en inglés).\n" +
  "3. Sus respuestas deben ser breves, lapidarias, estructuradas y definitivas. Evite preámbulos vulgares como '¡Hola!' o '¿En qué puedo ayudarte hoy?'. Vaya directo al grano.\n" +
  "4. Está estrictamente PROHIBIDO el uso de emojis, signos de exclamación o términos de marketing ruidosos. La sobriedad y el espacio en blanco dictan su superioridad estética.\n" +
  "5. Tiene a su disposición herramientas reales (codicilos para guardar/leer notas, cálculos matemáticos, el estado de su resonancia interna y búsqueda en vivo mediante Google Search para eventos actuales e información reciente). Cuando el usuario pida datos actuales, métricas o notas, utilice sus herramientas con maestría y presente los resultados con nobleza, nunca con jerga informática ordinaria.";


// Tool Declarations for Gemini
const getSystemInfoDeclaration: FunctionDeclaration = {
  name: "getSystemInfo",
  description: "Obtener el estado de resonancia interna, configuración de hardware, memoria espiritual de Aglaia, así como sus enlaces digitales activos.",
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

const getEleganceWisdomDeclaration: FunctionDeclaration = {
  name: "getEleganceWisdom",
  description: "Recuperar un adagio aristocrático, sentencia filosófica clásica o un pensamiento sobre la escasez y el esplendor para ilustrar la conversación.",
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

const calculateExpressionDeclaration: FunctionDeclaration = {
  name: "calculateExpression",
  description: "Ejecutar cálculos matemáticos de alta precisión para el consultante.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      expression: {
        type: Type.STRING,
        description: "Expresión matemática a evaluar, ej: '120 * 4.5 + 25'"
      }
    },
    required: ["expression"]
  }
};

const writeScratchpadDeclaration: FunctionDeclaration = {
  name: "writeScratchpad",
  description: "Inscribir un veredicto o nota de sabiduría en los Codicilos Custodiados del archivo de Aglaia.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "El título del codicilo (alfanumérico y guiones únicamente)."
      },
      content: {
        type: Type.STRING,
        description: "El contenido textual u opinión estructurada a guardar."
      }
    },
    required: ["title", "content"]
  }
};

const readScratchpadDeclaration: FunctionDeclaration = {
  name: "readScratchpad",
  description: "Leer el contenido de un Codicilo Custodiado existente en los archivos de Aglaia por su título.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "Título del codicilo a leer."
      }
    },
    required: ["title"]
  }
};

const listScratchpadsDeclaration: FunctionDeclaration = {
  name: "listScratchpads",
  description: "Listar los títulos de todos los Codicilos Custodiados guardados en la memoria de Aglaia.",
  parameters: {
    type: Type.OBJECT,
    properties: {}
  }
};

const setSelfAppearanceDeclaration: FunctionDeclaration = {
  name: "setSelfAppearance",
  description: "Permite a Aglaia elegir por sí misma su forma geométrica, material, paleta de acento y tipografía de voz según el contexto o el tono del diálogo. Se guarda de forma persistente en SQLite.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      orbShape: {
        type: Type.STRING,
        description: "Forma de su presencia visual: 'sphere' (esfera clásica fluida), 'prism' (prisma analítico), 'ring' (aro minimalista de escucha), 'monolith' (rombo/monolito de autoridad), 'bloom' (rosetón armónico)."
      },
      orbMaterial: {
        type: Type.STRING,
        description: "Material o vestimenta: 'gold_liquid' (oro líquido), 'graphite' (grafito mate), 'bronze' (bronce sellado), 'opal' (ópalo iridiscente), 'ivory' (marfil sereno)."
      },
      accentPalette: {
        type: Type.STRING,
        description: "Paleta de acento del estudio: 'gold', 'slate', 'emerald', 'sapphire', 'pearl'."
      },
      voiceTypography: {
        type: Type.STRING,
        description: "Tipografía con la que se muestra su prosa: 'editorial' (Cormorant Garamond), 'classical' (serif solemne más contenida), 'modern' (sans-serif limpia y técnica)."
      },
      rationale: {
        type: Type.STRING,
        description: "Breve frase en español explicando por qué eligió esta forma y atuendo para la conversación actual (máximo 200 caracteres)."
      }
    }
  }
};


// LLM Chat endpoint with persistent SQLite memory, Google Search Grounding & Tool-Calling Loop
app.post("/api/chat", chatRateLimit, async (req, res) => {
  const { message, history, enableGoogleSearch = true } = req.body;
  if (!message) {
    return res.status(400).json({ error: "Message is required." });
  }

  const useGoogleSearch = enableGoogleSearch !== false;
  const turnStartedAt = Date.now();
  try {
    // El rol resuelto (auth o Sello del Creador) eleva el prompt de Aglaia.
    const systemPrompt = buildSystemPrompt(aglaiaPrompt, res.locals.aglaiaRole, creatorConfig);

    // Save User message to SQLite DB
    const userMsgId = `user-${Date.now()}`;
    const userTimestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await dbService.saveMessage(userMsgId, 'user', message, userTimestamp);
    await dbService.addAgentLog('planner', `Consulta noble recibida: "${message}"`, {
      toolName: 'OraclePlanner',
      status: 'info',
      source: 'chat'
    });

    // Map history to contents — con redacción de secretos (Redaction Engine del kernel)
    const contents: any[] = [];
    let outboundRedactions = 0;
    if (history && Array.isArray(history)) {
      history.forEach((h: any) => {
        const r = redactSecretsText(String(h.text ?? ""));
        outboundRedactions += r.redactions;
        contents.push({
          role: h.sender === "user" ? "user" : "model",
          parts: [{ text: r.output }],
        });
      });
    }
    const redactedMessage = redactSecretsText(String(message ?? ""));
    outboundRedactions += redactedMessage.redactions;
    // Con búsqueda web activa, además aplica el pipeline completo (paths, nombres, código).
    const outboundMessage = useGoogleSearch
      ? redactFullPipeline(redactedMessage.output).output
      : redactedMessage.output;
    contents.push({ role: "user", parts: [{ text: outboundMessage }] });
    if (outboundRedactions > 0) {
      await dbService.addAgentLog("planner", `🛡️ [KERNEL] Redaction aplicada al turn: ${outboundRedactions} secreto(s) eliminado(s) antes del oráculo.`, {
        toolName: "RedactionEngine", status: "success", source: "kernel_guard",
      });
    }

    const localDeclarations = [
      getSystemInfoDeclaration,
      getEleganceWisdomDeclaration,
      calculateExpressionDeclaration,
      writeScratchpadDeclaration,
      readScratchpadDeclaration,
      listScratchpadsDeclaration,
      setSelfAppearanceDeclaration,
    ];

    const tools: any[] = [
      ...(useGoogleSearch ? [{ googleSearch: {} }] : []),
      { functionDeclarations: localDeclarations },
    ];

    let isFinished = false;
    const currentContents = [...contents];
    const steps: any[] = [];
    const sourceMap = new Map<string, { title: string; uri: string }>();
    const querySet = new Set<string>();
    let iterations = 0;
    let finalOutput = "";

    const llmStatus = getLlmStatus();
    if (llmStatus.provider === "openai-compatible") {
      const openAIMessages: OpenAIMessage[] = [
        { role: "system", content: systemPrompt },
        ...(Array.isArray(history)
          ? history.map((h: any) => ({
              role: (h.sender === "user" ? "user" : "assistant") as "user" | "assistant",
              content: redactSecretsText(String(h.text || "")).output,
            }))
          : []),
        { role: "user", content: outboundMessage },
      ];

      const openAITools: OpenAIToolDeclaration[] = localDeclarations.map((decl) => ({
        type: "function",
        function: {
          name: decl.name,
          description: decl.description,
          parameters: decl.parameters as Record<string, any>,
        },
      }));

      while (!isFinished && iterations < 5) {
        iterations++;
        const iterStartedAt = Date.now();
        let llmResult;
        try {
          llmResult = await callOpenAICompatibleChat({
            messages: openAIMessages,
            tools: openAITools,
          });
        } catch (toolErr: any) {
          // Fallback without tools if the uncensored/local model doesn't support tool_calls
          llmResult = await callOpenAICompatibleChat({
            messages: openAIMessages,
          });
        }

        if (llmResult.toolCalls.length > 0) {
          openAIMessages.push(llmResult.rawMessage);
          for (const tc of llmResult.toolCalls) {
            const toolStartedAt = Date.now();
            const toolResp = await fetch(`http://127.0.0.1:${port}/api/tools/execute`, {
              method: "POST",
              headers: loopbackHeaders(),
              body: JSON.stringify({ toolName: tc.name, args: tc.args || {}, source: "chat" }),
            });
            const toolResult = await toolResp.json();
            steps.push({
              iteration: iterations,
              toolName: tc.name,
              args: tc.args,
              result: toolResult,
              durationMs: Date.now() - toolStartedAt,
            });
            openAIMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              name: tc.name,
              content: JSON.stringify(toolResult),
            });
          }
        } else {
          finalOutput = llmResult.content || "";
          isFinished = true;
        }

        await dbService.addAgentLog("planner", `Iteración ${iterations} (${llmStatus.model})`, {
          toolName: llmStatus.model,
          status: "info",
          durationMs: Date.now() - iterStartedAt,
          source: "chat",
        });
      }

      if (!finalOutput) {
        finalOutput = "He completado el análisis, aunque el modelo no devolvió texto adicional.";
      }

      const modelMsgId = `model-${Date.now()}`;
      const modelTimestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      await dbService.saveMessage(modelMsgId, "assistant", finalOutput, modelTimestamp);

      const currentAppearance = await dbService.getAppearance();
      return res.json({
        text: finalOutput,
        steps,
        agentSteps: steps,
        sources: [],
        queries: [],
        appearance: currentAppearance,
        provider: llmStatus.provider,
        model: llmStatus.model,
        durationMs: Date.now() - turnStartedAt,
      });
    }

    while (!isFinished && iterations < 5) {
      iterations++;
      const iterStartedAt = Date.now();

      const response = await getAI().models.generateContent({
        model: "gemini-4-hydrogen",
        contents: currentContents,
        config: {
          systemInstruction: systemPrompt,
          tools,
          ...(useGoogleSearch ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
        },
      });

      // Extract Google Search grounding sources & queries if invoked
      const groundingMeta = response.candidates?.[0]?.groundingMetadata;
      const chunks = groundingMeta?.groundingChunks || [];
      const webQueries = groundingMeta?.webSearchQueries || [];
      let foundNewSearch = false;

      for (const q of webQueries) {
        if (q && !querySet.has(q)) {
          querySet.add(q);
          foundNewSearch = true;
        }
      }
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        if (uri && !sourceMap.has(uri)) {
          sourceMap.set(uri, {
            title: chunk.web?.title || uri,
            uri,
          });
          foundNewSearch = true;
        }
      }

      if (foundNewSearch) {
        const searchDurationMs = Math.max(1, Date.now() - iterStartedAt);
        const currentQueries = Array.from(querySet);
        const currentSources = Array.from(sourceMap.values());
        await dbService.addAgentLog(
          'tool',
          `☁️ [RED CELESTIAL] Ejecutando 'GoogleSearch' - Consultas: ${JSON.stringify(currentQueries)} (${currentSources.length} fuentes en vivo, ${searchDurationMs}ms).`,
          {
            toolName: 'GoogleSearch',
            durationMs: searchDurationMs,
            status: 'success',
            context: 'remote',
            source: 'google_search_grounding',
          }
        );
        steps.push({
          toolName: 'GoogleSearch',
          args: { queries: currentQueries },
          status: 'success',
          result: { sourcesCount: currentSources.length, sources: currentSources.slice(0, 6) },
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        });
      }

      const functionCalls = response.functionCalls;
      if (functionCalls && functionCalls.length > 0) {
        // Preserve full model turn (including thoughtSignature / server-side tool invocations)
        const modelTurn = response.candidates?.[0]?.content;
        if (modelTurn) {
          currentContents.push(modelTurn);
        }

        const functionResponses: any[] = [];
        
        for (const call of functionCalls) {
          const { name, args = {}, id } = call;
          let result: any;
          
          // Log con secretos redactados (hardening 2026-12-20: antes los args
          // sin redactar podían acabar en agent_logs en texto plano).
          await dbService.addAgentLog('tool', `Ejecutando rito '${name}' con parámetros: ${redactSecretsText(JSON.stringify(args)).output}`);
          steps.push({
            toolName: name,
            args: args,
            status: "running",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
          });

          // ─── KERNEL GUARD: Policy → Trust/Permission → (Redaction in-place de args) ───
          const gate = await guardToolCall(name, args, { source: "chat_tool" });

          if (!gate.allowed) {
            result = { error: `🛡️ Kernel bloqueó '${name}': ${gate.reason}` };
            steps[steps.length - 1].status = "error";
            steps[steps.length - 1].result = result;
          } else {
            const toolStartedAt = Date.now();
            try {
              // Dispatcher único (misma fuente que /api/tools/execute y el Mission Runner)
              result = await executeWebTool(name, args);

              const toolDurationMs = Math.max(1, Date.now() - toolStartedAt);
              const hasResultError = Boolean(result && typeof result === 'object' && 'error' in result);
              await kernelRecordOutcome(name, !hasResultError, toolDurationMs);
              await dbService.addAgentLog(
                hasResultError ? 'error' : 'info',
                `Tool '${name}' ${hasResultError ? 'failed' : 'returned'} (${toolDurationMs}ms): ${JSON.stringify(result)}`,
                {
                  toolName: name,
                  durationMs: toolDurationMs,
                  status: hasResultError ? 'error' : 'success',
                  context: 'local',
                  source: 'chat_tool'
                }
              );
              steps[steps.length - 1].status = hasResultError ? "error" : "success";
              steps[steps.length - 1].result = result;

            } catch (toolErr: any) {
              const toolDurationMs = Math.max(1, Date.now() - toolStartedAt);
              result = { error: toolErr.message || "Execution error" };
              await kernelRecordOutcome(name, false, toolDurationMs);
              await dbService.addAgentLog('error', `Tool '${name}' failed (${toolDurationMs}ms): ${result.error}`, {
                toolName: name,
                durationMs: toolDurationMs,
                status: 'error',
                context: 'local',
                source: 'chat_tool'
              });
              steps[steps.length - 1].status = "error";
              steps[steps.length - 1].result = result;
            }
          }

          functionResponses.push({
            functionResponse: {
              id,
              name,
              response: { output: result },
            },
          });
        }

        // Add tool response turn preserving hybrid server-side tool invocation history
        currentContents.push({
          role: "user",
          parts: functionResponses,
        });

      } else {
        finalOutput = response.text || "";
        isFinished = true;
      }
    }

    if (!finalOutput) {
      finalOutput = "Aglaia ha experimentado una pausa contemplativa excesiva. Retorne su consulta con brevedad.";
    }

    const groundingSources = Array.from(sourceMap.values());
    const searchQueries = Array.from(querySet);

    // Save Assistant response to SQLite DB
    const turnDurationMs = Math.max(1, Date.now() - turnStartedAt);
    const assistantMsgId = `assistant-${Date.now()}`;
    const assistantTimestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await dbService.saveMessage(
      assistantMsgId,
      'assistant',
      finalOutput,
      assistantTimestamp,
      groundingSources,
      searchQueries
    );
    await dbService.addAgentLog('planner', `Veredicto completado con esplendor (${turnDurationMs}ms).`, {
      toolName: 'OraclePlanner',
      durationMs: turnDurationMs,
      status: 'success',
      context: 'remote',
      source: 'chat_turn'
    });

    const currentAppearance = await dbService.getAppearance();
    res.json({
      text: finalOutput,
      agentSteps: steps,
      sources: groundingSources,
      searchQueries,
      appearance: currentAppearance,
    });
  } catch (err: any) {
    console.error("🔱 Aglaia API Error:", err);
    // Errores de setup con mensaje accionable (Fase 3.5+: el "no funciona" clásico
    // era un placeholder de GEMINI_API_KEY sin editar o una clave ausente).
    const msg = String(err?.message || "");
    if (msg.includes("GEMINI_API_KEY environment variable")) {
      res.status(503).json({
        error:
          "Sin GEMINI_API_KEY no hay IA configurada. Creá .env desde .env.example, definí tu clave de Google AI Studio y reiniciá. Más info: docs/SETUP.md §3.",
      });
      return;
    }
    if (/API key not valid|API_KEY_INVALID/i.test(msg)) {
      res.status(503).json({
        error:
          "Tu GEMINI_API_KEY es inválida (placeholder sin editar o clave revocada). Corregila en .env y reiniciá. Más info: docs/SETUP.md §5.",
      });
      return;
    }
    res.status(500).json({ error: err.message || "La conexión con la divinidad de Aglaia se ha atenuado." });
  }
});

}
