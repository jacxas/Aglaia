import { describe, it, expect, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import {
  loadCreatorConfig,
  verifyCreatorKey,
  presentCreatorKey,
  isValidCreatorToken,
  revokeCreatorToken,
  attachRoleResolution,
  requireCreator,
  buildSystemPrompt,
  isCreatorChat,
  describeCreatorPrivileges,
  isCreatorRecognitionAvailable,
} from "./creator";

const BASE_PROMPT = "Usted es Aglaia, la diosa del brillo.";

function fakeReq(overrides: Partial<Pick<Request, "path" | "headers">> = {}): Request {
  return { path: "/api/chat", headers: {}, ...overrides } as Request;
}

function fakeRes(locals: Record<string, any> = {}) {
  const res = {
    locals,
    statusCode: 200,
    jsonBody: undefined as any,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: any) {
      res.jsonBody = body;
      return res;
    },
  } as unknown as Response & { statusCode: number; jsonBody: any };
  return res;
}

function runAttach(mw: ReturnType<typeof attachRoleResolution>, req: Request, res: Response) {
  let nextCalled = false;
  mw(req, res, (() => {
    nextCalled = true;
  }) as NextFunction);
  return { nextCalled, res };
}

function runRequire(req: Request, res: Response) {
  let nextCalled = false;
  requireCreator(req, res, (() => {
    nextCalled = true;
  }) as NextFunction);
  return { nextCalled };
}

describe("loadCreatorConfig", () => {
  it("aplica defaults nobles sin variables de entorno", () => {
    const config = loadCreatorConfig({});
    expect(config.key).toBe("");
    expect(config.name).toBe("su Creador");
    expect(config.telegramChatId).toBeNull();
    expect(config.unrestricted).toBe(false);
  });

  it("parsea el chat ID de Telegram numérico y descarta basura", () => {
    expect(loadCreatorConfig({ AGLAIA_CREATOR_CHAT_ID: "123456789" }).telegramChatId).toBe(123456789);
    expect(loadCreatorConfig({ AGLAIA_CREATOR_CHAT_ID: "@canal" }).telegramChatId).toBeNull();
  });

  it("reconoce el modo unrestricted", () => {
    expect(loadCreatorConfig({ AGLAIA_CREATOR_UNRESTRICTED: "1" }).unrestricted).toBe(true);
  });
});

describe("verifyCreatorKey / presentación", () => {
  const config = loadCreatorConfig({ AGLAIA_CREATOR_KEY: "sello-secreto-999" });

  it("acepta la clave correcta y rechaza la incorrecta", () => {
    expect(verifyCreatorKey(config, "sello-secreto-999")).toBe(true);
    expect(verifyCreatorKey(config, "otra-clave")).toBe(false);
  });

  it("sin clave configurada no hay presentación por clave", () => {
    expect(verifyCreatorKey(loadCreatorConfig({}), "lo-que-sea")).toBe(false);
  });

  it("presentCreatorKey devuelve token válido solo con la clave correcta", () => {
    const token = presentCreatorKey(config, "sello-secreto-999");
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(isValidCreatorToken(token)).toBe(true);
    expect(isValidCreatorToken("no-existe")).toBe(false);
    expect(presentCreatorKey(config, "mala")).toBeNull();
  });

  it("revokeCreatorToken invalida el token", () => {
    const token = presentCreatorKey(config, "sello-secreto-999");
    expect(revokeCreatorToken(token)).toBe(true);
    expect(isValidCreatorToken(token)).toBe(false);
  });
});

describe("attachRoleResolution", () => {
  const config = loadCreatorConfig({ AGLAIA_CREATOR_KEY: "sello-secreto-999" });
  const mw = attachRoleResolution(config);

  it("ignora rutas fuera de /api", () => {
    const { res } = runAttach(mw, fakeReq({ path: "/" }), fakeRes());
    expect(res.locals.aglaiaRole).toBeUndefined();
  });

  it("deja el rol de la sesión de auth intacto cuando no hay sello", () => {
    const { res } = runAttach(mw, fakeReq(), fakeRes({ aglaiaRole: "user" }));
    expect(res.locals.aglaiaRole).toBe("user");
  });

  it("invitado sin credenciales queda 'guest'", () => {
    const { res } = runAttach(mw, fakeReq(), fakeRes());
    expect(res.locals.aglaiaRole).toBe("guest");
  });

  it("eleva a 'creator' con la cookie del sello válida", () => {
    const token = presentCreatorKey(config, "sello-secreto-999");
    const { res } = runAttach(
      mw,
      fakeReq({ headers: { cookie: `aglaia_creator=${token}` } }),
      fakeRes({ aglaiaRole: "user" })
    );
    expect(res.locals.aglaiaRole).toBe("creator");
  });

  it("la cookie del sello también funciona en modo local abierto (guest → creator)", () => {
    const token = presentCreatorKey(config, "sello-secreto-999");
    const { res } = runAttach(mw, fakeReq({ headers: { cookie: `aglaia_creator=${token}` } }), fakeRes());
    expect(res.locals.aglaiaRole).toBe("creator");
  });

  it("una cookie de sello inválida no concede nada", () => {
    const { res } = runAttach(mw, fakeReq({ headers: { cookie: `aglaia_creator=${"a".repeat(64)}` } }), fakeRes());
    expect(res.locals.aglaiaRole).toBe("guest");
  });
});

describe("requireCreator", () => {
  it("deja pasar al Creador", () => {
    expect(runRequire(fakeReq(), fakeRes({ aglaiaRole: "creator" })).nextCalled).toBe(true);
  });

  it("deniega a user y guest con 403", () => {
    const user = fakeRes({ aglaiaRole: "user" });
    expect(runRequire(fakeReq(), user).nextCalled).toBe(false);
    expect(user.statusCode).toBe(403);
    const guest = fakeRes({});
    expect(runRequire(fakeReq(), guest).nextCalled).toBe(false);
    expect(guest.statusCode).toBe(403);
  });
});

describe("buildSystemPrompt", () => {
  const config = loadCreatorConfig({ AGLAIA_CREATOR_NAME: "Don Jacxas" });

  it("guest y user reciben el prompt base sin addendum", () => {
    expect(buildSystemPrompt(BASE_PROMPT, "guest", config)).toBe(BASE_PROMPT);
    expect(buildSystemPrompt(BASE_PROMPT, "user", config)).toBe(BASE_PROMPT);
    expect(buildSystemPrompt(BASE_PROMPT, undefined, config)).toBe(BASE_PROMPT);
  });

  it("el Creador recibe el addendum de linaje con su nombre", () => {
    const prompt = buildSystemPrompt(BASE_PROMPT, "creator", config);
    expect(prompt.startsWith(BASE_PROMPT)).toBe(true);
    expect(prompt).toContain("RECONOCIMIENTO DE LINAJE");
    expect(prompt).toContain("Don Jacxas");
    expect(prompt).toContain("Sello del Creador");
  });
});

describe("isCreatorChat", () => {
  it("matchea exactamente el chat configurado", () => {
    const config = loadCreatorConfig({ AGLAIA_CREATOR_CHAT_ID: "42" });
    expect(isCreatorChat(config, 42)).toBe(true);
    expect(isCreatorChat(config, 43)).toBe(false);
    expect(isCreatorChat(loadCreatorConfig({}), 42)).toBe(false);
  });
});

describe("describeCreatorPrivileges / disponibilidad", () => {
  it("el catálogo de prerrogativas no está vacío y tiene ids únicos", () => {
    const powers = describeCreatorPrivileges(loadCreatorConfig({}));
    expect(powers.length).toBeGreaterThanOrEqual(4);
    expect(new Set(powers.map((p) => p.id)).size).toBe(powers.length);
  });

  it("el reconocimiento está disponible con clave dedicada o con API key", () => {
    expect(isCreatorRecognitionAvailable(loadCreatorConfig({ AGLAIA_CREATOR_KEY: "k" }), false)).toBe(true);
    expect(isCreatorRecognitionAvailable(loadCreatorConfig({}), true)).toBe(true);
    expect(isCreatorRecognitionAvailable(loadCreatorConfig({}), false)).toBe(false);
  });
});
