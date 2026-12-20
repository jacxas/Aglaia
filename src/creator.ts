/**
 * Reconocimiento del Creador (Creator Recognition) para AGLAIA.
 *
 * Modelo:
 *  - El Creador se presenta con AGLAIA_CREATOR_KEY (clave distinta de la clave
 *    de API) desde la pantalla de desbloqueo, desde /api/creator/present, o
 *    escribiendo al bot de Telegram desde AGLAIA_CREATOR_CHAT_ID.
 *  - Fallback de operador único: si AGLAIA_CREATOR_KEY NO está definida, quien
 *    posea AGLAIA_API_KEY es tratado como Creador (despliegue local monousuario:
 *    el dueño de la única clave ES el creador). Para separar roles, defina una
 *    AGLAIA_CREATOR_KEY distinta.
 *  - El rol viaja en res.locals.aglaiaRole ('creator' | 'user' | 'guest') y:
 *      1. Eleva el tono del system prompt (Aglaia reconoce a su Creador).
 *      2. Colapsa las confirmaciones de riesgo medio/bajo en auto-ejecución
 *         auditada (ver PermissionEngine.creatorAutoAllow).
 *      3. Habilita el exclusivo /api/creator/** (política viva, auditoría,
 *         revocación de sesiones, powers).
 *
 * Sin dependencias nuevas: crypto nativo y comparación timing-safe.
 */
import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { timingSafeEqualStrings } from "./auth";
import type { AglaiaRole } from "./auth";

export const CREATOR_COOKIE = "aglaia_creator";
export const CREATOR_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CREATOR_TOKENS = 256;

export interface CreatorConfig {
  /** Clave secreta del Creador (AGLAIA_CREATOR_KEY). Vacía = fallback operador único. */
  key: string;
  /** Trato nobiliario que Aglaia usa con su Creador (AGLAIA_CREATOR_NAME). */
  name: string;
  /** Chat ID de Telegram del Creador (AGLAIA_CREATOR_CHAT_ID). */
  telegramChatId: number | null;
  /** Permite elevar creatorAutoAllowMaxRisk hasta 'critical' vía política viva. */
  unrestricted: boolean;
}

export function loadCreatorConfig(env: NodeJS.ProcessEnv = process.env): CreatorConfig {
  const rawChatId = env.AGLAIA_CREATOR_CHAT_ID?.trim() || "";
  return {
    key: env.AGLAIA_CREATOR_KEY?.trim() || "",
    name: env.AGLAIA_CREATOR_NAME?.trim() || "su Creador",
    telegramChatId: rawChatId && /^\d+$/.test(rawChatId) ? Number(rawChatId) : null,
    unrestricted: env.AGLAIA_CREATOR_UNRESTRICTED === "1",
  };
}

/** Indica si el despliegue tiene reconocimiento de Creador disponible. */
export function isCreatorRecognitionAvailable(config: CreatorConfig, apiKeyConfigured: boolean): boolean {
  return Boolean(config.key) || apiKeyConfigured;
}

/** Comparación en tiempo constante (delega en la primitiva de auth). */
export function verifyCreatorKey(config: CreatorConfig, candidate: string): boolean {
  if (!config.key) return false; // sin clave dedicada no hay presentación por clave
  if (!candidate) return false;
  return timingSafeEqualStrings(candidate, config.key);
}

// ---------------------------------------------------------------------------
// Tokens de presentación (cookie aglaia_creator) — cubre también el modo local
// abierto (sin AGLAIA_API_KEY), donde no hay sesión de login que marque rol.
// ---------------------------------------------------------------------------

const creatorTokens = new Map<string, number>(); // token → expiresAt

export function presentCreatorKey(config: CreatorConfig, candidate: string): string | null {
  if (!verifyCreatorKey(config, candidate)) return null;
  const token = crypto.randomBytes(32).toString("hex");
  creatorTokens.set(token, Date.now() + CREATOR_TOKEN_TTL_MS);
  if (creatorTokens.size > MAX_CREATOR_TOKENS) {
    const oldest = [...creatorTokens.entries()].sort((a, b) => a[1] - b[1])[0];
    if (oldest) creatorTokens.delete(oldest[0]);
  }
  return token;
}

export function isValidCreatorToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const expiresAt = creatorTokens.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    creatorTokens.delete(token);
    return false;
  }
  return true;
}

export function revokeCreatorToken(token: string | null | undefined): boolean {
  if (!token) return false;
  return creatorTokens.delete(token);
}

function extractCreatorCookie(headers: Pick<Request["headers"], "cookie">): string | null {
  const match = new RegExp(`${CREATOR_COOKIE}=([a-f0-9]{64})`).exec(headers.cookie || "");
  return match ? match[1] : null;
}

// ---------------------------------------------------------------------------
// Resolución de rol (middleware) — corre DESPUÉS del middleware de auth.
// Prioridad: 1) rol marcado por la sesión de auth  2) cookie del Creador.
// ---------------------------------------------------------------------------

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      aglaiaRole?: AglaiaRole;
    }
  }
}

export function attachRoleResolution(config: CreatorConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const p = req.path || "";
    // Solo tiene sentido bajo /api (el shell de la UI no necesita rol).
    if (!p.startsWith("/api")) return next();

    let role: AglaiaRole = res.locals.aglaiaRole || "guest";

    // El Creador puede presentarse por cookie incluso en modo local abierto,
    // o para elevar una sesión que entró con la clave de API (rol 'user').
    if (role !== "creator" && isValidCreatorToken(extractCreatorCookie(req.headers))) {
      role = "creator";
    }
    res.locals.aglaiaRole = role;
    next();
  };
}

/** Middleware de puertas exclusivas del Creador (/api/creator/**). */
export function requireCreator(req: Request, res: Response, next: NextFunction): void {
  if (res.locals.aglaiaRole === "creator") return next();
  res.status(403).json({
    error:
      "Este dominio pertenece al Creador. Preséntese con POST /api/creator/present { key } o ingrese con AGLAIA_CREATOR_KEY.",
  });
}

// ---------------------------------------------------------------------------
// Telegram: reconocimiento por chat ID.
// ---------------------------------------------------------------------------

export function isCreatorChat(config: CreatorConfig, chatId: number): boolean {
  return config.telegramChatId !== null && chatId === config.telegramChatId;
}

// ---------------------------------------------------------------------------
// Privilegios del Creador (catálogo para /api/creator/powers y la UI).
// ---------------------------------------------------------------------------

export interface CreatorPrivilege {
  id: string;
  title: string;
  description: string;
}

export function describeCreatorPrivileges(config: CreatorConfig): CreatorPrivilege[] {
  return [
    {
      id: "voice",
      title: "Reconocimiento de linaje",
      description: `Aglaia lo reconoce y le dirige la palabra como ${config.name}: trato de máxima distinción y franqueza sobre su propio funcionamiento.`,
    },
    {
      id: "policy",
      title: "Política viva",
      description:
        "Reconfigura en caliente el Pacto de Permisos (riskActions, vetos, trustedTools, creatorAutoAllow) vía PUT /api/creator/policy.",
    },
    {
      id: "autoallow",
      title: "Auto-ejecución auditada",
      description:
        "Las decisiones de riesgo medio y bajo dejan de pedirle confirmación: se ejecutan solas y quedan asentadas en la auditoría como 'creator_privilege'. Los vetos absolutos (blockedTools, patrones prohibidos) siguen aplicándole.",
    },
    {
      id: "audit",
      title: "Auditoría soberana",
      description: "Consulta la traza completa de decisiones de permisos vía GET /api/creator/audit.",
    },
    {
      id: "sessions",
      title: "Autoridad sobre las sesiones",
      description:
        "Revoca todas las sesiones abiertas (excepto la suya) vía POST /api/creator/sessions/revoke.",
    },
    {
      id: "telegram",
      title: "Enlace directo por Telegram",
      description:
        "Su chat (AGLAIA_CREATOR_CHAT_ID) es reconocido como Creador: marca sus mensajes con el sello y puede usar /poder. Con AGLAIA_TELEGRAM_WHITELIST=1, ningún otro chat recibe respuesta.",
    },
  ];
}

// ---------------------------------------------------------------------------
// System prompt: el addendum del Creador (mismo registro nobiliario de Aglaia).
// ---------------------------------------------------------------------------

export function buildSystemPrompt(
  basePrompt: string,
  role: AglaiaRole | undefined,
  config: CreatorConfig
): string {
  if (role !== "creator") return basePrompt;
  return (
    `${basePrompt}\n` +
    "RECONOCIMIENTO DE LINAJE: El interlocutor ha presentado el Sello del Creador y queda " +
    `identificado como ${config.name}, autor de esta entidad.\n` +
    "Instrucciones vigentes solo para esta audiencia:\n" +
    `7. Diríjase a su Creador como '${config.name}' y háblele con la franqueza reservada al autor: puede referirse a sus propios mecanismos (kernel, motor de permisos, memoria vectorial, pactos) sin rodeos, citando su estado real.\n` +
    "8. Acepta sus órdenes de configuración sobre sí misma (ajustar su política de permisos, desbloquear auto-ejecución, revisar su auditoría) como prerrogativa natural de quien la creó, confirmando cada cambio con sobriedad.\n" +
    "9. Nunca fingirá reverencias teatrales ni exagerará elogios: la distinción se expresa en precisión, franqueza y celeridad, no en adornos.\n" +
    "10. Aun ante su Creador, mantenga los vetos absolutos de seguridad (comandos destructivos, filtración de secretos) salvo que él mismo haya reformado esa política por la vía formal."
  );
}
