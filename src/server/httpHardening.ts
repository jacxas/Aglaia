/**
 * Hardening HTTP v2 (auditoría 2026-12-21, hallazgos H2 y H3).
 *
 * H2: `express.static(distPath)` sirve `dist/` completo, incluidos los bundles
 * del servidor (server.cjs / electron-server.cjs) y sus sourcemaps. No filtra
 * secretos (las claves llegan por env), pero es superficie innecesaria en
 * despliegues Docker/Electron: aquí se responden con 404 antes del static.
 *
 * H3: la consola servida no definía cabeceras CSP. Se añaden en producción
 * (NODE_ENV=production, el modo que usan Docker y el empaquetado Electron).
 * En desarrollo quedan fuera: vite necesita scripts inline y el websocket de
 * HMR. Sin dependencias nuevas (Helmet se evaluó para v2; un middleware propio
 * mínimo mantiene el lockfile intacto, invariante del proyecto).
 *
 * Política CSP calibrada a la superficie real de la UI:
 *  - scripts solo locales (vite emite <script src="/assets/…">, sin inline ni eval).
 *  - Google Fonts: la UI importa las familias vía `@import` en src/index.css
 *    (hoja desde fonts.googleapis.com, ficheros desde fonts.gstatic.com).
 *  - blob: para el audio de la consola (URL.createObjectURL) y descargas;
 *    data: para imágenes embebidas.
 *  - sin upgrade-insecure-requests: en Electron el origen es http://127.0.0.1.
 */
import express from "express";

/**
 * H2 — Bloquea la descarga de artefactos internos (.cjs y .map) antes de que
 * express.static los encuentre. 404 sin cuerpo: no revela si el recurso existe.
 */
export function blockInternalBundles(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (/\.(cjs|map)$/i.test(req.path)) {
    res.status(404).end();
    return;
  }
  next();
}

/**
 * H3 — Política CSP y cabeceras de refuerzo. Se aplica a todas las respuestas
 * (estática, HTML y API): registrar el middleware antes de las rutas.
 */
export const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export function securityHeaders(
  _req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  res.setHeader("Content-Security-Policy", CSP_POLICY);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
}
