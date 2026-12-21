/**
 * Tests del hardening 2026-12-21 (auditoría):
 *  - fetchGuarded en modelLoader: los redirects se revalidan contra el guard
 *    SSRF (antes redirect:"follow" permitía saltar a loopback/metadata).
 *  - assertModelPathInModelsDir: /api/engine/start solo acepta rutas dentro
 *    del directorio de modelos.
 *  - Rate limit de /api/creator/present (fuerza bruta del Sello del Creador).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import dns from "node:dns";
import path from "node:path";
import { fetchManifest, assertModelPathInModelsDir } from "./modelLoader";
import {
  checkPresentRateLimit,
  recordPresentFailure,
  clearPresentFailures,
  MAX_PRESENT_ATTEMPTS,
} from "./creatorRoutes";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchGuarded: revalidación SSRF de redirects", () => {
  beforeEach(() => {
    // DNS simulado: los hosts de prueba resuelven a una IP pública; los
    // literales IP se devuelven tal cual (comportamiento de dns.lookup real).
    vi.spyOn(dns.promises, "lookup").mockImplementation(async (host: string) => {
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
        return [{ address: host, family: 4 }] as never;
      }
      return [{ address: "93.184.216.34", family: 4 }] as never;
    });
  });

  it("un redirect hacia la metadata cloud (169.254.169.254) se bloquea", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data/" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchManifest("http://example.com/manifest.json")).rejects.toThrow(/SSRF/);
    // Solo hubo un fetch: el guard cortó en la revalidación del hop 2.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("un redirect hacia loopback (127.0.0.1) se bloquea", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { Location: "http://127.0.0.1:6379/" } })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchManifest("http://example.com/manifest.json")).rejects.toThrow(/SSRF/);
  });

  it("un redirect legítimo a host público se sigue y entrega el manifest", async () => {
    const manifest = { version: "1", adapters: {} };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { Location: "https://cdn.example.com/m.json" } })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(manifest), { status: 200, headers: { "Content-Type": "application/json" } })
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchManifest("http://example.com/manifest.json");
    expect(result.version).toBe("1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("el Authorization de Hugging Face no viaja en un redirect a un tercero", async () => {
    process.env.HF_TOKEN = "hf_secret_token";
    const manifest = { version: "2", adapters: {} };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { Location: "https://evil.example.com/m.json" } })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(manifest), { status: 200, headers: { "Content-Type": "application/json" } })
      );
    vi.stubGlobal("fetch", fetchMock);

    await fetchManifest("https://huggingface.co/manifest.json");

    const firstInit = fetchMock.mock.calls[0][1] as RequestInit;
    const secondInit = fetchMock.mock.calls[1][1] as RequestInit;
    const firstHeaders = new Headers(firstInit.headers as HeadersInit);
    const secondHeaders = new Headers(secondInit.headers as HeadersInit);
    expect(firstHeaders.get("Authorization")).toBe("Bearer hf_secret_token");
    expect(secondHeaders.get("Authorization")).toBeNull();
  });

  it("más de 5 redirects → error", async () => {
    const fetchMock = vi.fn();
    for (let i = 0; i < 6; i++) {
      fetchMock.mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { Location: `https://hop-${i}.example.com/next` } })
      );
    }
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchManifest("http://example.com/manifest.json")).rejects.toThrow(/redirects/);
  });
});

describe("assertModelPathInModelsDir (engine/start)", () => {
  it("ruta dentro del directorio de modelos → aceptada y resuelta", () => {
    const inside = path.join(process.cwd(), "models", "modelo.gguf");
    const resolved = assertModelPathInModelsDir(inside);
    expect(path.resolve(resolved)).toBe(path.resolve(inside));
  });

  it("ruta fuera del directorio de modelos → rechazada", () => {
    expect(() => assertModelPathInModelsDir("/etc/passwd")).toThrow(/directorio de modelos/);
    expect(() => assertModelPathInModelsDir(path.join(process.cwd(), "src", "db.ts"))).toThrow(
      /directorio de modelos/
    );
    expect(() => assertModelPathInModelsDir("../../secreto.bin")).toThrow(/directorio de modelos/);
  });

  it("override AGLAIA_ALLOW_ANY_MODEL_PATH=1 permite rutas arbitrarias", () => {
    process.env.AGLAIA_ALLOW_ANY_MODEL_PATH = "1";
    const resolved = assertModelPathInModelsDir("/opt/otro/modelo.gguf");
    expect(resolved).toBe(path.resolve("/opt/otro/modelo.gguf"));
  });
});

describe("rate limit de /api/creator/present", () => {
  it("permite intentos por debajo del máximo y bloquea al llegar", () => {
    const ip = "audit-test-ip-1";
    clearPresentFailures(ip);
    for (let i = 0; i < MAX_PRESENT_ATTEMPTS; i++) {
      expect(checkPresentRateLimit(ip).allowed).toBe(true);
      recordPresentFailure(ip);
    }
    const rl = checkPresentRateLimit(ip);
    expect(rl.allowed).toBe(false);
    expect(rl.retryAfterSec).toBeGreaterThan(0);
    clearPresentFailures(ip);
  });

  it("limpiar los fallos reabre el acceso (login exitoso)", () => {
    const ip = "audit-test-ip-2";
    for (let i = 0; i < MAX_PRESENT_ATTEMPTS; i++) recordPresentFailure(ip);
    expect(checkPresentRateLimit(ip).allowed).toBe(false);
    clearPresentFailures(ip);
    expect(checkPresentRateLimit(ip).allowed).toBe(true);
  });

  it("la ventana expirada vuelve a permitir intentos", () => {
    const ip = "audit-test-ip-3";
    const past = Date.now() - 2 * 60_000; // ventana ya expirada
    for (let i = 0; i < MAX_PRESENT_ATTEMPTS; i++) recordPresentFailure(ip, past);
    expect(checkPresentRateLimit(ip).allowed).toBe(true);
    clearPresentFailures(ip);
  });
});
