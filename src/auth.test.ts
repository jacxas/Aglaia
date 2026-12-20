import { describe, it, expect, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import {
  createAuthStore,
  createAuthMiddleware,
  createLoginHandler,
  createCheckHandler,
  timingSafeEqualStrings,
  SESSION_COOKIE,
  MAX_SESSIONS,
  pruneExpiredSessions,
} from "./auth";

const KEY = "clave-de-prueba-123";

function fakeReq(overrides: Partial<Pick<Request, "path" | "headers" | "body" | "ip">> = {}): Request {
  return { path: "/api/logs", headers: {}, body: {}, ip: "127.0.0.1", ...overrides } as Request;
}

function fakeRes() {
  const res: Partial<Response> & { statusCode: number; jsonBody: any; cookies: Record<string, any>; locals: Record<string, any> } = {
    statusCode: 200,
    jsonBody: undefined,
    cookies: {},
    locals: {},
  };
  res.status = ((code: number) => {
    res.statusCode = code;
    return res as Response;
  }) as Response["status"];
  res.json = ((body: any) => {
    res.jsonBody = body;
    return res as Response;
  }) as Response["json"];
  res.cookie = ((name: string, value: string, _opts?: any) => {
    res.cookies[name] = value;
    return res as Response;
  }) as Response["cookie"];
  return res as Response & { statusCode: number; jsonBody: any; cookies: Record<string, any> };
}

function runMiddleware(auth: ReturnType<typeof createAuthMiddleware>, req: Request) {
  let nextCalled = false;
  const res = fakeRes();
  auth(req, res, (() => {
    nextCalled = true;
  }) as NextFunction);
  return { nextCalled, res };
}

describe("timingSafeEqualStrings", () => {
  it("acepta cadenas iguales", () => {
    expect(timingSafeEqualStrings("abc123", "abc123")).toBe(true);
  });
  it("rechaza cadenas distintas", () => {
    expect(timingSafeEqualStrings("abc123", "abc124")).toBe(false);
  });
  it("rechaza longitudes distintas sin lanzar", () => {
    expect(timingSafeEqualStrings("corta", "una-cadena-mucho-mas-larga")).toBe(false);
  });
});

describe("auth middleware (con clave configurada)", () => {
  let store = createAuthStore();
  let auth = createAuthMiddleware(KEY, store);

  beforeEach(() => {
    store = createAuthStore();
    auth = createAuthMiddleware(KEY, store);
  });

  it("deja pasar rutas no-API (shell de la UI)", () => {
    expect(runMiddleware(auth, fakeReq({ path: "/" })).nextCalled).toBe(true);
    expect(runMiddleware(auth, fakeReq({ path: "/assets/index.js" })).nextCalled).toBe(true);
  });

  it("deja pasar /healthz y /api/auth/login", () => {
    expect(runMiddleware(auth, fakeReq({ path: "/healthz" })).nextCalled).toBe(true);
    expect(runMiddleware(auth, fakeReq({ path: "/api/auth/login" })).nextCalled).toBe(true);
  });

  it("rechaza /api/** sin credenciales con 401", () => {
    const { nextCalled, res } = runMiddleware(auth, fakeReq());
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);
    expect(res.jsonBody.error).toMatch(/No autenticado/);
  });

  it("acepta Authorization: Bearer correcto", () => {
    const { nextCalled, res } = runMiddleware(
      auth,
      fakeReq({ headers: { authorization: `Bearer ${KEY}` } })
    );
    expect(nextCalled).toBe(true);
    expect(res.statusCode).toBe(200);
  });

  it("rechaza Bearer incorrecto con 401", () => {
    const { nextCalled, res } = runMiddleware(
      auth,
      fakeReq({ headers: { authorization: "Bearer clave-equivocada" } })
    );
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);
  });

  it("acepta cookie de sesión válida", () => {
    const token = "a".repeat(64);
    store.sessions.set(token, Date.now() + 60_000);
    const { nextCalled } = runMiddleware(
      auth,
      fakeReq({ headers: { cookie: `${SESSION_COOKIE}=${token}` } })
    );
    expect(nextCalled).toBe(true);
  });

  it("rechaza y limpia la cookie de sesión expirada", () => {
    const token = "b".repeat(64);
    store.sessions.set(token, Date.now() - 1_000);
    const { nextCalled, res } = runMiddleware(
      auth,
      fakeReq({ headers: { cookie: `${SESSION_COOKIE}=${token}` } })
    );
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);
    expect(store.sessions.has(token)).toBe(false);
  });

  it("acepta cualquier ruta /api en modo local (sin clave)", () => {
    const openAuth = createAuthMiddleware("", createAuthStore());
    const { nextCalled, res } = runMiddleware(openAuth, fakeReq());
    expect(nextCalled).toBe(true);
    expect(res.statusCode).toBe(200);
  });
});

describe("login handler", () => {
  let store = createAuthStore();
  let login = createLoginHandler(KEY, store);

  beforeEach(() => {
    store = createAuthStore();
    login = createLoginHandler(KEY, store);
  });

  it("rechaza clave incorrecta con 401", () => {
    const res = fakeRes();
    login(fakeReq({ body: { key: "mala" } }), res);
    expect(res.statusCode).toBe(401);
    expect(res.jsonBody.error).toMatch(/incorrecta/);
  });

  it("canjea clave correcta por cookie de sesión HttpOnly", () => {
    const res = fakeRes();
    login(fakeReq({ body: { key: KEY } }), res);
    expect(res.statusCode).toBe(200);
    // Sin AGLAIA_CREATOR_KEY definida, la clave de API es del Creador (operador único).
    expect(res.jsonBody).toEqual({ ok: true, role: "creator" });
    const token = res.cookies[SESSION_COOKIE];
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(store.sessions.get(token)).toBeGreaterThan(Date.now());
  });

  it("aplica rate limit tras MAX_LOGIN_ATTEMPTS intentos (429)", () => {
    for (let i = 0; i < 10; i++) {
      const res = fakeRes();
      login(fakeReq({ body: { key: "mala" } }), res);
      expect(res.statusCode).toBe(401);
    }
    const res = fakeRes();
    login(fakeReq({ body: { key: "mala" } }), res);
    expect(res.statusCode).toBe(429);
    // Incluso con la clave correcta, durante la ventana se exige esperar.
    const resOk = fakeRes();
    login(fakeReq({ body: { key: KEY } }), resOk);
    expect(resOk.statusCode).toBe(429);
  });

  it("responde 400 si no hay clave configurada", () => {
    const noAuth = createLoginHandler("", createAuthStore());
    const res = fakeRes();
    noAuth(fakeReq({ body: { key: "lo-que-sea" } }), res);
    expect(res.statusCode).toBe(400);
  });
});

describe("session pruning", () => {
  it("removes roles for expired and evicted sessions", () => {
    const store = createAuthStore();
    const expiredToken = "e".repeat(64);
    store.sessions.set(expiredToken, Date.now() - 1);
    store.roles.set(expiredToken, "creator");

    for (let i = 0; i <= MAX_SESSIONS; i++) {
      const token = String(i).padStart(64, "0");
      store.sessions.set(token, Date.now() + 60_000);
      store.roles.set(token, "user");
    }

    expect(pruneExpiredSessions(store)).toBe(2);
    expect(store.sessions.size).toBe(MAX_SESSIONS);
    expect(store.roles.has(expiredToken)).toBe(false);
    expect(store.roles.has("0".repeat(64))).toBe(false);
  });
});

describe("check handler", () => {
  it("reporta auth habilitada cuando hay clave", () => {
    const res = fakeRes();
    createCheckHandler(KEY)(fakeReq(), res);
    expect(res.jsonBody).toEqual({ ok: true, authEnabled: true, creatorEnabled: true });
  });
  it("reporta modo local sin clave", () => {
    const res = fakeRes();
    createCheckHandler("")(fakeReq(), res);
    expect(res.jsonBody).toEqual({ ok: true, authEnabled: false, creatorEnabled: false });
  });
});
