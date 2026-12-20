/**
 * Guard SSRF del modelLoader (hardening 2026-12-20):
 *  - assertPublicHttpUrl bloquea esquemas no-http, credenciales embebidas y
 *    hosts privados/loopback/link-local (169.254.169.254, 127.0.0.1, 10/8…).
 *  - El HF_TOKEN solo va a huggingface.co y subdominios reales
 *    (antes endsWith aceptaba 'evilhuggingface.co').
 */
import { describe, it, expect } from "vitest";
import { assertPublicHttpUrl, isHuggingFaceHost, fetchManifest, downloadWithResume } from "./modelLoader";

describe("assertPublicHttpUrl (SSRF guard)", () => {
  it("URL pública válida → pasa y devuelve el parseo", async () => {
    const parsed = await assertPublicHttpUrl("https://example.com/models/manifest.json", "Test");
    expect(parsed.hostname).toBe("example.com");
  });

  it("esquema no-http → rechazado", async () => {
    await expect(assertPublicHttpUrl("file:///etc/passwd", "Test")).rejects.toThrow(/http\/https/);
    await expect(assertPublicHttpUrl("ftp://example.com/x", "Test")).rejects.toThrow(/http\/https/);
  });

  it("credenciales embebidas → rechazado", async () => {
    await expect(
      assertPublicHttpUrl("https://user:pass@example.com/x", "Test")
    ).rejects.toThrow(/credenciales/);
  });

  it("loopback y link-local (metadata cloud) → bloqueados", async () => {
    await expect(
      assertPublicHttpUrl("http://127.0.0.1:8080/manifest.json", "Test")
    ).rejects.toThrow(/SSRF/);
    await expect(
      assertPublicHttpUrl("http://169.254.169.254/latest/meta-data/", "Test")
    ).rejects.toThrow(/SSRF/);
  });

  it("rangos privados por DNS → bloqueados", async () => {
    // El DNS del sandbox resuelve 'localhost' textual → bloqueado por nombre.
    await expect(assertPublicHttpUrl("http://localhost:3001/x", "Test")).rejects.toThrow(/SSRF/);
    await expect(assertPublicHttpUrl("http://api.internal.local/x", "Test")).rejects.toThrow(/SSRF/);
  });

  it("URL malformada → rechazada", async () => {
    await expect(assertPublicHttpUrl("no-es-una-url", "Test")).rejects.toThrow(/inválida/);
  });
});

describe("isHuggingFaceHost (anti-suffix spoofing)", () => {
  it("dominio real y subdominios → true", () => {
    expect(isHuggingFaceHost("huggingface.co")).toBe(true);
    expect(isHuggingFaceHost("cdn.huggingface.co")).toBe(true);
  });

  it("sufijos falsables → false", () => {
    expect(isHuggingFaceHost("evilhuggingface.co")).toBe(false);
    expect(isHuggingFaceHost("not-huggingface.co")).toBe(false);
  });
});

describe("integración: fetchManifest y downloadWithResume fallan ANTES de hacer fetch", () => {
  it("fetchManifest con host interno → error SSRF sin salir a la red", async () => {
    await expect(
      fetchManifest("http://169.254.169.254/latest/meta-data/")
    ).rejects.toThrow(/SSRF/);
  });

  it("downloadWithResume con filename de traversal → rechazado sin descargar", async () => {
    await expect(
      downloadWithResume({ url: "https://example.com/model.gguf", filename: "../pwned.gguf" })
    ).rejects.toThrow(/inseguro/);
  });
});
