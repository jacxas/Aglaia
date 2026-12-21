/**
 * Auth mínima para AGLAIA (bloqueador P0 de la auditoría).
 *
 * Modelo:
 *  - Si AGLAIA_API_KEY está definida, todo /api/** exige autenticación,
 *    salvo /healthz y /api/auth/login.
 *  - Dos formas de autenticar:
 *      1. Cookie de sesión (flujo web): POST /api/auth/login { key } → HttpOnly cookie.
 *      2. Header Authorization: Bearer <AGLAIA_API_KEY> (clientes programáticos).
 *  - Si AGLAIA_API_KEY no está definida, el server arranca en modo local abierto
 *    (comportamiento anterior) con warning explícito en el arranque.
 *
 * Sin dependencias nuevas: crypto nativo, comparación timing-safe, sesiones en memoria
 * (TTL 7 días) y rate-limit de intentos de login por IP (ventana de 60 s).
 */
import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

export const SESSION_COOKIE = "aglaia_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_LOGIN_ATTEMPTS = 10;
export const LOGIN_WINDOW_MS = 60_000;
// Hardening 2026-12-20: el Map de sesiones crecía sin límite (una sesión por
// login exitoso nunca se podaba salvo uso expirado). Se acota y se poda.
export const MAX_SESSIONS = 1000;

/** Rol del solicitante. 'guest' = sin credenciales (modo local abierto). */
export type AglaiaRole = "creator" | "user" | "guest";

export interface AuthStore {
  /** token de sesión → timestamp de expiración */
  sessions: Map<string, number>;
  /** token de sesión → rol asignado en el login (paralelo a sessions) */
  roles: Map<string, AglaiaRole>;
  /** ip → contador de intentos fallidos con ventana */
  attempts: Map<string, { count: number; resetAt: number }>;
}

export function createAuthStore(): AuthStore {
  const store: AuthStore = { sessions: new Map(), roles: new Map(), attempts: new Map() };
  // Poda periódica de sesiones expiradas (10 min) para acotar memoria.
  const timer = setInterval(() => pruneExpiredSessions(store), 10 * 60 * 1000);
  // No mantener el proceso vivo solo por el timer.
  (timer as any).unref?.();
  return store;
}

/** Elimina sesiones expiradas y, si sigue excediendo el cap, evicta las más viejas. */
export function pruneExpiredSessions(store: AuthStore): number {
  const now = Date.now();
  let removed = 0;
  for (const [token, expiresAt] of store.sessions) {
    if (expiresAt <= now) {
      store.sessions.delete(token);
      store.roles.delete(token);
      removed++;
    }
  }
  while (store.sessions.size > MAX_SESSIONS) {
    const oldest = [...store.sessions.entries()].sort((a, b) => a[1] - b[1])[0];
    if (!oldest) break;
    store.sessions.delete(oldest[0]);
    store.roles.delete(oldest[0]);
    removed++;
  }
  return removed;
}

/**
 * Resuelve el rol que corresponde a una clave presentada.
 *  - Si hay clave de Creador: matchea creator → 'creator', matchea api → 'user'.
 *  - Si NO hay clave de Creador (operador único): la clave de API es del Creador.
 */
export function resolveRoleForKey(
  apiKey: string,
  creatorKey: string,
  candidate: string
): AglaiaRole | null {
  if (!candidate) return null;
  if (creatorKey && timingSafeEqualStrings(candidate, creatorKey)) return "creator";
  if (apiKey && timingSafeEqualStrings(candidate, apiKey)) {
    return creatorKey ? "user" : "creator";
  }
  return null;
}

/** Comparación en tiempo constante para no filtrar la clave por timing. */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    // Comparar igual consume tiempo constante aunque las longitudes difieran.
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

function extractBearer(headers: Pick<Request["headers"], "authorization">): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(headers.authorization || "");
  return match ? match[1].trim() : null;
}

function extractSessionCookie(headers: Pick<Request["headers"], "cookie">): string | null {
  const match = new RegExp(`${SESSION_COOKIE}=([a-f0-9]{64})`).exec(headers.cookie || "");
  return match ? match[1] : null;
}

function isValidSession(store: AuthStore, token: string | null): boolean {
  if (!token) return false;
  const expiresAt = store.sessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    store.sessions.delete(token);
    store.roles.delete(token);
    return false;
  }
  return true;
}

/** Middleware que protege /api/** (excepto /api/auth/login) cuando hay clave configurada.
 *  Al autenticar, marca res.locals.aglaiaRole con el rol del solicitante. */
export function createAuthMiddleware(apiKey: string, store: AuthStore, creatorKey = "") {
  return (req: Request, res: Response, next: NextFunction): void => {
    const p = req.path || "";

    // El shell de la UI (HTML/JS/CSS) es público: solo protegemos la API.
    if (!p.startsWith("/api")) return next();
    // El login y el healthcheck quedan abiertos por diseño.
    if (p === "/api/auth/login") return next();
    if (p === "/healthz") return next();

    // Modo local abierto (sin clave configurada): no bloquea nada.
    if (!apiKey) return next();

    const bearer = extractBearer(req.headers);
    if (bearer && timingSafeEqualStrings(bearer, apiKey)) {
      res.locals.aglaiaRole = resolveRoleForKey(apiKey, creatorKey, bearer);
      return next();
    }

    const sessionToken = extractSessionCookie(req.headers);
    if (isValidSession(store, sessionToken)) {
      res.locals.aglaiaRole = (sessionToken && store.roles.get(sessionToken)) || "user";
      return next();
    }

    res.status(401).json({
      error: "No autenticado. POST /api/auth/login { key } o header Authorization: Bearer <AGLAIA_API_KEY>.",
    });
  };
}

/** POST /api/auth/login — canjea la clave por una cookie de sesión HttpOnly.
 *  Con creatorKey definida: la clave del Creador marca la sesión como 'creator',
 *  la clave de API como 'user'. Sin creatorKey, la clave de API es del Creador. */
export function createLoginHandler(apiKey: string, store: AuthStore, creatorKey = "") {
  return (req: Request, res: Response): void => {
    if (!apiKey) {
      res.status(400).json({ error: "Auth no configurada: AGLAIA_API_KEY no está definida en el servidor." });
      return;
    }
    const ip = req.ip || "unknown";
    const now = Date.now();
    const record = store.attempts.get(ip);
    if (record && record.resetAt > now && record.count >= MAX_LOGIN_ATTEMPTS) {
      const waitSec = Math.ceil((record.resetAt - now) / 1000);
      res.status(429).json({ error: `Demasiados intentos fallidos. Probá de nuevo en ${waitSec}s.` });
      return;
    }

    const candidate = typeof req.body?.key === "string" ? req.body.key : "";
    const role = resolveRoleForKey(apiKey, creatorKey, candidate);
    if (!role) {
      const next = record && record.resetAt > now ? record : { count: 0, resetAt: now + LOGIN_WINDOW_MS };
      next.count += 1;
      store.attempts.set(ip, next);
      res.status(401).json({ error: "Clave incorrecta." });
      return;
    }

    store.attempts.delete(ip);
    const token = crypto.randomBytes(32).toString("hex");
    store.sessions.set(token, now + SESSION_TTL_MS);
    store.roles.set(token, role);
    pruneExpiredSessions(store);
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "strict",
      // Hardening 2026-12-21: detrás de proxy TLS (con AGLAIA_TRUST_PROXY=1)
      // la cookie solo viaja por HTTPS; en HTTP local sigue funcionando.
      secure: req.secure,
      path: "/",
      maxAge: SESSION_TTL_MS,
    });
    res.json({ ok: true, role });
  };
}

/** GET /api/auth/check — el frontend lo usa para saber si hay que desbloquear. */
export function createCheckHandler(apiKey: string, creatorKey = "") {
  return (_req: Request, res: Response): void => {
    res.json({
      ok: true,
      authEnabled: Boolean(apiKey),
      creatorEnabled: Boolean(apiKey || creatorKey),
    });
  };
}
