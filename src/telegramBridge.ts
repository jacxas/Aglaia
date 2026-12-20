export interface TelegramBridgeStatus {
  enabled: boolean;
  running: boolean;
  botUsername?: string;
  lastError?: string;
  /** Nº de chats autorizados. null = allow-list sin configurar (acepta todos, con warning). */
  allowedChatsConfigured: boolean;
}

let isRunning = false;
let botUsername: string | undefined;
let lastError: string | undefined;
let stopRequested = false;

// Hardening 2026-12-20 (P1): sin allow-list, CUALQUIER persona que descubra el
// bot (el token se filtra fácilmente por reenvío de updates/typos) puede
// conversar con Aglaia y consumir tu cuota de Gemini / ejecutar tools.
// Configurar AGLAIA_TELEGRAM_ALLOWED_CHATS="123456789,987654321" (IDs de chat
// autorizados; se pueden obtener con getUpdates). Si no está definida, el
// bridge sigue aceptando todos pero queda marcado en /api/telegram/status.
let allowedChatIds: Set<number> | null = null;
const warnedChats = new Set<number>();

export function getAllowedChatIds(): Set<number> | null {
  if (allowedChatIds !== null) return allowedChatIds;
  const raw = process.env.AGLAIA_TELEGRAM_ALLOWED_CHATS?.trim() || "";
  if (!raw) return null;
  allowedChatIds = new Set(
    raw.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n !== 0)
  );
  return allowedChatIds;
}

function isChatAllowed(chatId: number): boolean {
  const allowed = getAllowedChatIds();
  if (!allowed || allowed.size === 0) return true;
  if (allowed.has(chatId)) return true;
  if (!warnedChats.has(chatId)) {
    warnedChats.add(chatId);
    console.warn(`[Telegram] Chat ${chatId} RECHAZADO: no está en AGLAIA_TELEGRAM_ALLOWED_CHATS.`);
  }
  return false;
}

export function getTelegramStatus(): TelegramBridgeStatus {
  return {
    enabled: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    running: isRunning,
    botUsername,
    lastError,
    allowedChatsConfigured: Boolean(process.env.AGLAIA_TELEGRAM_ALLOWED_CHATS?.trim()),
  };
}

async function telegramApi(token: string, method: string, body?: Record<string, any>): Promise<any> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data: any = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram API ${method} failed: ${data.description || res.status}`);
  }
  return data.result;
}

async function sendChunkedMessage(token: string, chatId: number, text: string): Promise<void> {
  const maxLen = 4000;
  const clean = text.trim() || "…";
  for (let i = 0; i < clean.length; i += maxLen) {
    await telegramApi(token, "sendMessage", {
      chat_id: chatId,
      text: clean.slice(i, i + maxLen),
    });
  }
}

export interface TelegramConfirmRequest {
  id: string;
  toolName: string;
  reason: string;
  resolve: (approved: boolean) => void;
}

const pendingConfirmations = new Map<string, TelegramConfirmRequest>();

export async function sendTelegramConfirmation(
  token: string,
  chatId: number,
  toolName: string,
  reason: string
): Promise<boolean> {
  const confirmId = `cfg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      if (pendingConfirmations.has(confirmId)) {
        pendingConfirmations.delete(confirmId);
        resolve(false);
      }
    }, 60_000);

    pendingConfirmations.set(confirmId, {
      id: confirmId,
      toolName,
      reason,
      resolve: (approved: boolean) => {
        clearTimeout(timer);
        pendingConfirmations.delete(confirmId);
        resolve(approved);
      },
    });

    telegramApi(token, "sendMessage", {
      chat_id: chatId,
      text: `⚠️ Confirmación requerida para ejecutar "${toolName}":\n${reason}`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Autorizar", callback_data: `approve:${confirmId}` },
            { text: "❌ Denegar", callback_data: `deny:${confirmId}` },
          ],
        ],
      },
    }).catch(() => {
      clearTimeout(timer);
      pendingConfirmations.delete(confirmId);
      resolve(false);
    });
  });
}

async function handleCallbackQuery(token: string, cq: any): Promise<void> {
  const data: string = cq.data || "";
  const chatId = cq.message?.chat?.id;
  const callbackQueryId = cq.id;

  await telegramApi(token, "answerCallbackQuery", { callback_query_id: callbackQueryId }).catch(() => {});

  if (data.startsWith("approve:")) {
    const confirmId = data.slice("approve:".length);
    const pending = pendingConfirmations.get(confirmId);
    if (pending) {
      pending.resolve(true);
      if (chatId && cq.message?.message_id) {
        await telegramApi(token, "editMessageText", {
          chat_id: chatId,
          message_id: cq.message.message_id,
          text: `✅ Autorizado: ${pending.toolName}`,
        }).catch(() => {});
      }
    }
  } else if (data.startsWith("deny:")) {
    const confirmId = data.slice("deny:".length);
    const pending = pendingConfirmations.get(confirmId);
    if (pending) {
      pending.resolve(false);
      if (chatId && cq.message?.message_id) {
        await telegramApi(token, "editMessageText", {
          chat_id: chatId,
          message_id: cq.message.message_id,
          text: `❌ Denegado: ${pending.toolName}`,
        }).catch(() => {});
      }
    }
  }
}

export function startTelegramBridge(options: {
  onMessage: (chatId: number, text: string, username?: string) => Promise<string>;
  onClear?: (chatId: number) => Promise<void>;
  getStatusText?: () => string;
  /** Chat ID reconocido como Creador (AGLAIA_CREATOR_CHAT_ID). */
  creatorChatId?: number | null;
  /** Trato nobiliario del Creador, para los mensajes del puente. */
  creatorName?: string;
  /** Si es true, los chats que no sean el del Creador no reciben respuesta. */
  whitelistOnly?: boolean;
}): void {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return;
  }
  if (isRunning) {
    return;
  }

  const allowed = getAllowedChatIds();
  if (!allowed || allowed.size === 0) {
    console.warn(
      "⚠️  [Telegram] AGLAIA_TELEGRAM_ALLOWED_CHATS no definida: el bot responderá a CUALQUIER chat " +
      "que lo encuentre (consume tu cuota de Gemini). Configúrala con los chat IDs autorizados."
    );
  } else {
    console.log(`[Telegram] Allow-list activa: ${allowed.size} chat(s) autorizado(s).`);
  }

  stopRequested = false;
  isRunning = true;
  lastError = undefined;

  (async () => {
    try {
      const me = await telegramApi(token, "getMe");
      botUsername = me?.username;
      console.log(`[Telegram] Bridge active as @${botUsername || "unknown"}`);
    } catch (err: any) {
      lastError = err?.message || "Failed to connect to Telegram";
      console.error("[Telegram] Startup error:", lastError);
      isRunning = false;
      return;
    }

    let offset = 0;
    while (!stopRequested) {
      try {
        const updates: any[] = await telegramApi(token, "getUpdates", {
          offset,
          timeout: 25,
          allowed_updates: ["message", "callback_query"],
        });

        for (const update of updates) {
          offset = update.update_id + 1;

          const cq = update.callback_query;
          if (cq) {
            // Callbacks (approve/deny) solo del chat donde se pidieron.
            const cqChatId = cq.message?.chat?.id;
            if (cqChatId && !isChatAllowed(cqChatId)) {
              continue;
            }
            await handleCallbackQuery(token, cq);
            continue;
          }

          const msg = update.message;
          if (!msg?.text || !msg?.chat?.id) continue;

          const chatId: number = msg.chat.id;
          if (!isChatAllowed(chatId)) continue;
          const text: string = msg.text.trim();
          const username: string | undefined = msg.from?.username || msg.from?.first_name;
          const isCreator =
            options.creatorChatId !== null &&
            options.creatorChatId !== undefined &&
            chatId === options.creatorChatId;

          // Whitelist opcional: fuera del Creador, el bot no atiende a nadie.
          if (options.whitelistOnly && !isCreator) {
            await sendChunkedMessage(
              token,
              chatId,
              "Este enlace digital está reservado al Creador de Aglaia. Adiós."
            );
            continue;
          }

          if (text === "/start") {
            await sendChunkedMessage(
              token,
              chatId,
              isCreator
                ? `A su servicio, ${options.creatorName || "mi Creador"}. Soy Aglaia y reconozco su sello. Formule su consulta con claridad.`
                : "A su servicio. Soy Aglaia. Formule su consulta con claridad."
            );
            continue;
          }

          if (text === "/poder") {
            if (isCreator) {
              const statusText = options.getStatusText ? options.getStatusText() : "Sistema operativo.";
              await sendChunkedMessage(
                token,
                chatId,
                `Sello del Creador reconocido.\nPrerrogativas activas: voz de linaje, auto-ejecución auditada, política viva, auditoría soberana.\n\n${statusText}`
              );
            } else {
              await sendChunkedMessage(
                token,
                chatId,
                "Ese mandato pertenece al Creador. Configure AGLAIA_CREATOR_CHAT_ID con este chat si es usted."
              );
            }
            continue;
          }

          if (text === "/status") {
            const statusText = options.getStatusText
              ? options.getStatusText()
              : "Sistema operativo.";
            await sendChunkedMessage(token, chatId, statusText);
            continue;
          }

          if (text === "/clear") {
            if (options.onClear) {
              await options.onClear(chatId);
            }
            await sendChunkedMessage(token, chatId, "Memoria de la sesión despejada.");
            continue;
          }

          await telegramApi(token, "sendChatAction", {
            chat_id: chatId,
            action: "typing",
          }).catch(() => {});

          try {
            // El sello del Creador viaja en el propio mensaje: /api/chat lo
            // reconoce y el addendum de prompt activa el trato de linaje.
            const userMessage = isCreator
              ? `[Sello del Creador presentado] ${text}`
              : username
                ? `[Telegram @${username}] ${text}`
                : text;
            const reply = await options.onMessage(chatId, userMessage, username);
            await sendChunkedMessage(token, chatId, reply);
          } catch (err: any) {
            await sendChunkedMessage(
              token,
              chatId,
              `Se ha producido un contratiempo al procesar su solicitud: ${err?.message || "Error interno"}`
            );
          }
        }
      } catch (err: any) {
        lastError = err?.message || "Polling error";
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    isRunning = false;
  })();
}

export function stopTelegramBridge(): void {
  stopRequested = true;
}
