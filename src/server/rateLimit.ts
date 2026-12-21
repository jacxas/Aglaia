/**
 * Rate limiting simple de ventana fija para endpoints costosos.
 * /api/chat dispara hasta 5 iteraciones de Gemini + Google Search por llamada:
 * sin límite, cualquier cliente autenticado (o cualquiera en modo abierto)
 * puede quemar la cuota del LLM (DoS de coste). Auditoría 2026-12-21.
 */
import express from "express";

// /api/chat dispara hasta 5 iteraciones de Gemini + Google Search por llamada:
// sin límite, cualquier cliente autenticado (o cualquiera en modo abierto)
// puede quemar la cuota del LLM (DoS de coste). Auditoría 2026-12-21.
type RateRecord = { count: number; resetAt: number };
export function createRateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, RateRecord>();
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const ip = req.ip || "unknown";
    const now = Date.now();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    const rec = hits.get(ip);
    if (rec && rec.resetAt > now && rec.count >= max) {
      const waitSec = Math.ceil((rec.resetAt - now) / 1000);
      res.status(429).json({ error: `Demasiadas solicitudes. Reintentá en ${waitSec}s.` });
      return;
    }
    const updated = rec && rec.resetAt > now ? rec : { count: 0, resetAt: now + windowMs };
    updated.count += 1;
    hits.set(ip, updated);
    next();
  };
}
