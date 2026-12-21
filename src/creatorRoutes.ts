/**
 * Rutas exclusivas del Creador (/api/creator/**).
 *
 * Todas (salvo present y whoami) exigen rol 'creator' resuelto por
 * attachRoleResolution + requireCreator (src/creator.ts).
 *
 * El "Covenant Engine" es la instancia viva de PermissionEngine que este
 * módulo registra: el Creador consulta y reforma su política de permisos en
 * caliente, y la auditoría completa queda a la vista. El kernel puede adjuntar
 * esta misma instancia (getCovenantEngine) al instanciar ReasonerEngine para
 * que la política reformada por el Creador gobierne también el loop cognitivo.
 */
import type { Express, Request, Response } from "express";
import { PermissionEngine } from "./PermissionEngine";
import { SovereignEventBus } from "./orbiter_kernel";
import type { AuthStore } from "./auth";
import {
  requireCreator,
  describeCreatorPrivileges,
  presentCreatorKey,
  revokeCreatorToken,
  isValidCreatorToken,
  CREATOR_COOKIE,
  CREATOR_TOKEN_TTL_MS,
  type CreatorConfig,
} from "./creator";
import { SESSION_COOKIE } from "./auth";

// --- Covenant Engine (PermissionEngine vivo del dominio del Creador) ---
let covenantEngine: PermissionEngine | null = null;

export function getCovenantEngine(): PermissionEngine {
  if (!covenantEngine) {
    covenantEngine = new PermissionEngine(new SovereignEventBus());
  }
  return covenantEngine;
}

const RISK_LEVELS = ["low", "medium", "high", "critical"] as const;
const POLICY_ACTIONS = ["allow", "confirm", "block"] as const;

// ---------------------------------------------------------------------------
// Hardening 2026-12-21: rate limit de POST /api/creator/present.
// Antes no tenía límite: permitía fuerza bruta de AGLAIA_CREATOR_KEY desde la
// API pública (el rate limit de /api/auth/login no cubría esta ruta).
// ---------------------------------------------------------------------------
export const MAX_PRESENT_ATTEMPTS = 10;
export const PRESENT_WINDOW_MS = 60_000;

const presentAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkPresentRateLimit(
  ip: string,
  now: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  if (presentAttempts.size > 10_000) {
    for (const [k, v] of presentAttempts) if (v.resetAt <= now) presentAttempts.delete(k);
  }
  const rec = presentAttempts.get(ip);
  if (rec && rec.resetAt > now && rec.count >= MAX_PRESENT_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((rec.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordPresentFailure(ip: string, now: number = Date.now()): void {
  const rec = presentAttempts.get(ip);
  const next = rec && rec.resetAt > now ? rec : { count: 0, resetAt: now + PRESENT_WINDOW_MS };
  next.count += 1;
  presentAttempts.set(ip, next);
}

export function clearPresentFailures(ip: string): void {
  presentAttempts.delete(ip);
}

/** Valida y sanitiza un override de política antes de aplicarlo al engine. */
export function sanitizePolicyOverride(body: any): Record<string, any> {
  const out: Record<string, any> = {};
  if (!body || typeof body !== "object") return out;

  if (Array.isArray(body.blockedTools)) {
    out.blockedTools = body.blockedTools.map(String).filter(Boolean).slice(0, 100);
  }
  if (Array.isArray(body.alwaysConfirmTools)) {
    out.alwaysConfirmTools = body.alwaysConfirmTools.map(String).filter(Boolean).slice(0, 100);
  }
  if (Array.isArray(body.trustedTools)) {
    out.trustedTools = body.trustedTools.map(String).filter(Boolean).slice(0, 100);
  }
  if (Array.isArray(body.blockedInputPatterns)) {
    out.blockedInputPatterns = body.blockedInputPatterns.map(String).slice(0, 100);
  }
  if (typeof body.blockOnSecretLeakage === "boolean") out.blockOnSecretLeakage = body.blockOnSecretLeakage;
  if (typeof body.blockDestructiveCommands === "boolean") out.blockDestructiveCommands = body.blockDestructiveCommands;
  if (typeof body.strictLocalOnly === "boolean") out.strictLocalOnly = body.strictLocalOnly;
  if (typeof body.confirmationTimeoutMs === "number" && Number.isFinite(body.confirmationTimeoutMs)) {
    out.confirmationTimeoutMs = Math.max(0, Math.floor(body.confirmationTimeoutMs));
  }
  if (typeof body.creatorAutoAllow === "boolean") out.creatorAutoAllow = body.creatorAutoAllow;
  if (typeof body.creatorAutoAllowMaxRisk === "string" && (RISK_LEVELS as readonly string[]).includes(body.creatorAutoAllowMaxRisk)) {
    out.creatorAutoAllowMaxRisk = body.creatorAutoAllowMaxRisk;
  }
  if (body.riskActions && typeof body.riskActions === "object") {
    const ra: Record<string, string> = {};
    for (const level of RISK_LEVELS) {
      const action = body.riskActions[level];
      if (typeof action === "string" && (POLICY_ACTIONS as readonly string[]).includes(action)) {
        ra[level] = action;
      }
    }
    if (Object.keys(ra).length > 0) out.riskActions = ra;
  }
  return out;
}

export function registerCreatorRoutes(
  app: Express,
  deps: { config: CreatorConfig; authStore: AuthStore; apiKeyConfigured: boolean }
) {
  const { config, authStore, apiKeyConfigured } = deps;

  // ------------------------------------------------------------------
  // POST /api/creator/present { key } — presentar el Sello del Creador.
  // Funciona en modo local abierto Y en modo con auth (cookie dedicada,
  // independiente de la sesión de login). 403 con mensaje noble si falla.
  // ------------------------------------------------------------------
  app.post("/api/creator/present", (req: Request, res: Response): void => {
    // Hardening 2026-12-21: rate limit de fuerza bruta (10/min por IP).
    const ip = req.ip || "unknown";
    const rl = checkPresentRateLimit(ip);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Demasiados intentos de sello. Reintentá en ${rl.retryAfterSec}s.`,
      });
      return;
    }
    const candidate = typeof req.body?.key === "string" ? req.body.key : "";
    const token = presentCreatorKey(config, candidate);
    if (!token) {
      recordPresentFailure(ip);
      res.status(403).json({
        error:
          "El sello no coincide. Ninguna distinción sin la clave del Creador (AGLAIA_CREATOR_KEY).",
      });
      return;
    }
    clearPresentFailures(ip);
    res.cookie(CREATOR_COOKIE, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: req.secure,
      path: "/",
      maxAge: CREATOR_TOKEN_TTL_MS,
    });
    res.json({ ok: true, role: "creator", name: config.name });
  });

  // POST /api/creator/withdraw — retirar el sello de este navegador.
  app.post("/api/creator/withdraw", (req: Request, res: Response): void => {
    const match = new RegExp(`${CREATOR_COOKIE}=([a-f0-9]{64})`).exec(req.headers.cookie || "");
    if (match) revokeCreatorToken(match[1]);
    res.clearCookie(CREATOR_COOKIE, { path: "/" });
    res.json({ ok: true, role: "guest" });
  });

  // ------------------------------------------------------------------
  // GET /api/creator/whoami — estado de reconocimiento (la UI lo consulta).
  // ------------------------------------------------------------------
  app.get("/api/creator/whoami", (req: Request, res: Response): void => {
    const role = res.locals.aglaiaRole || "guest";
    const recognized = role === "creator";
    res.json({
      role,
      recognized,
      name: recognized ? config.name : null,
      telegramLinked: config.telegramChatId !== null,
      recognitionAvailable: Boolean(config.key) || apiKeyConfigured,
      privileges: recognized ? describeCreatorPrivileges(config).map((p) => p.id) : [],
    });
  });

  // A partir de aquí: dominio soberano del Creador.
  app.use("/api/creator", requireCreator);

  // GET /api/creator/powers — catálogo nobiliario completo.
  app.get("/api/creator/powers", (_req: Request, res: Response): void => {
    res.json({ name: config.name, powers: describeCreatorPrivileges(config) });
  });

  // GET /api/creator/policy — política viva del Pacto de Permisos.
  app.get("/api/creator/policy", (_req: Request, res: Response): void => {
    res.json({ policy: getCovenantEngine().getPolicy(), unrestricted: config.unrestricted });
  });

  // PUT /api/creator/policy — reforma la política en caliente.
  app.put("/api/creator/policy", (req: Request, res: Response): void => {
    const overrides = sanitizePolicyOverride(req.body);
    if (Object.keys(overrides).length === 0) {
      res.status(400).json({ error: "Sin campos de política reconocibles en el cuerpo." });
      return;
    }
    // El techo 'critical' exige despliegue explícito (AGLAIA_CREATOR_UNRESTRICTED=1):
    // aun el Creador necesita declarar en el arranque que quiere ese poder.
    if (
      overrides.creatorAutoAllowMaxRisk === "critical" ||
      (Array.isArray(overrides.riskActions) === false &&
        overrides.riskActions &&
        (overrides.riskActions as Record<string, string>).critical === "allow")
    ) {
      if (!config.unrestricted) {
        res.status(403).json({
          error:
            "Elevar la auto-ejecución a riesgo CRITICAL exige arrancar con AGLAIA_CREATOR_UNRESTRICTED=1.",
        });
        return;
      }
    }
    const policy = getCovenantEngine().updatePolicy(overrides);
    res.json({ ok: true, policy });
  });

  // POST /api/creator/policy/reset — volver a la política fundacional.
  app.post("/api/creator/policy/reset", (_req: Request, res: Response): void => {
    res.json({ ok: true, policy: getCovenantEngine().resetPolicy() });
  });

  // GET /api/creator/audit — auditoría completa de decisiones.
  app.get("/api/creator/audit", (_req: Request, res: Response): void => {
    res.json({ audit: getCovenantEngine().getAuditTrail() });
  });

  // POST /api/creator/sessions/revoke — revoca todas las sesiones menos la propia.
  app.post("/api/creator/sessions/revoke", (req: Request, res: Response): void => {
    const match = new RegExp(`${SESSION_COOKIE}=([a-f0-9]{64})`).exec(req.headers.cookie || "");
    const ownToken = match ? match[1] : null;
    let revoked = 0;
    for (const token of [...authStore.sessions.keys()]) {
      if (token === ownToken) continue;
      authStore.sessions.delete(token);
      authStore.roles.delete(token);
      revoked++;
    }
    res.json({ ok: true, revoked, kept: ownToken ? 1 : 0 });
  });
}
