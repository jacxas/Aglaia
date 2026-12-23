/**
 * Tests del hardening HTTP v2 (auditoría 2026-12-21, hallazgos H2 y H3):
 *  - blockInternalBundles: los bundles del servidor y sus sourcemaps en dist/
 *    se sirven como 404 (antes quedaban descargables por HTTP en Docker/Electron).
 *  - securityHeaders: la consola en producción viaja con CSP y cabeceras de
 *    refuerzo; el CSP admite las Google Fonts de la UI sin abrir script-src.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { blockInternalBundles, CSP_POLICY, securityHeaders } from "./httpHardening";

const ORIGINAL_ENV = { ...process.env };

let fixtureDir = "";
let baseUrl = "";
let httpServer: Server;

beforeAll(async () => {
  process.env.NODE_ENV = "production";
  fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "aglaia-dist-"));
  fs.writeFileSync(
    path.join(fixtureDir, "index.html"),
    "<html><body>consola aglaia</body></html>"
  );
  fs.writeFileSync(path.join(fixtureDir, "server.cjs"), "// bundle interno");
  fs.writeFileSync(path.join(fixtureDir, "electron-server.cjs"), "// bundle interno");
  fs.mkdirSync(path.join(fixtureDir, "assets"));
  fs.writeFileSync(path.join(fixtureDir, "assets", "app.js"), "// bundle del cliente");
  fs.writeFileSync(path.join(fixtureDir, "assets", "app.cjs.map"), "{}");

  // Misma pila que el bootstrap en producción: headers → guard → static → SPA.
  const app = express();
  app.use(securityHeaders);
  app.use(blockInternalBundles);
  app.use(express.static(fixtureDir));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(fixtureDir, "index.html"));
  });

  await new Promise<void>((resolve) => {
    httpServer = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = httpServer.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  fs.rmSync(fixtureDir, { recursive: true, force: true });
  process.env = { ...ORIGINAL_ENV };
});

describe("H2: bundles internos y sourcemaps no se sirven por HTTP", () => {
  const casosBloqueados = [
    "/server.cjs",
    "/electron-server.cjs",
    "/server.cjs.map",
    "/assets/app.cjs.map",
    "/SERVER.CJS",
    "/server.cjs?v=1",
  ];

  for (const ruta of casosBloqueados) {
    it(`404 sin cuerpo para ${ruta}`, async () => {
      const res = await fetch(`${baseUrl}${ruta}`);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
    });
  }

  it("los assets legítimos del cliente siguen servidos", async () => {
    const js = await fetch(`${baseUrl}/assets/app.js`);
    expect(js.status).toBe(200);
    expect(await js.text()).toContain("bundle del cliente");

    const html = await fetch(`${baseUrl}/index.html`);
    expect(html.status).toBe(200);
    expect(await html.text()).toContain("consola aglaia");
  });
});

describe("H3: cabeceras de seguridad en producción", () => {
  it("la consola viaja con CSP, nosniff, X-Frame-Options y Referrer-Policy", async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe(CSP_POLICY);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("el CSP admite las Google Fonts de la UI sin abrir scripts", () => {
    expect(CSP_POLICY).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(CSP_POLICY).toContain("font-src 'self' https://fonts.gstatic.com");
    expect(CSP_POLICY).toContain("script-src 'self'");
    expect(CSP_POLICY).not.toContain("unsafe-eval");
    expect(CSP_POLICY).toContain("frame-ancestors 'none'");
  });

  it("blob: habilitado para media (audio de la consola) y descargas", () => {
    expect(CSP_POLICY).toContain("media-src 'self' blob:");
    expect(CSP_POLICY).toContain("img-src 'self' data: blob:");
  });
});
