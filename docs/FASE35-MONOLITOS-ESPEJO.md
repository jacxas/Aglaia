# Fase 3.5 — Monolitos divididos + espejo JSON eliminado

Cierra los dos últimos ítems del roadmap (`docs/AUDITORIA-2026-12-21.md`).

## 1. server.ts: 2.037 → 421 líneas (composition root)

La lógica de rutas se movió **verbatim** a módulos con inyección de dependencias
(`src/server/`), sin cambiar una sola línea de comportamiento:

| Módulo | Líneas | Contenido |
|---|---|---|
| `src/server/rateLimit.ts` | 32 | `createRateLimiter` (factory compartida) |
| `src/server/toolImplementations.ts` | 82 | Las 6 implementaciones reales de tools web |
| `src/server/routes/data.ts` | 394 | mensajes, scratchpads, logs (GET/POST/clear/seed), analytics, toda la superficie SQLite |
| `src/server/routes/taskQueue.ts` | 119 | `/api/tools/execute` (guard + confirmación Telegram) |
| `src/server/routes/orbiter.ts` | 49 | Orbiter Core (kernel compartido) |
| `src/server/routes/kernel.ts` | 194 | kernel status/graph/compile/plan/execute |
| `src/server/routes/integrations.ts` | 158 | llm/telegram status, modelos, engine, TTS |
| `src/server/routes/healers.ts` | 326 | gate + autoheal/codeheal/business-heal |
| `src/server/routes/chat.ts` | 472 | el loop oracular (Gemini + Search + tool-calling) |

`server.ts` queda como composition root: env, auth, rate limiter instances,
`getAI`, `AGLAIA_PROMPT`, `executeWebTool` (dispatcher único), registro de
módulos, bridge de Telegram y bootstrap. Cada módulo declara su interfaz de
dependencias (`XxxRoutesDeps`) — testeable y sin estado global oculto.

## 2. Espejo JSON eliminado (coste O(BD) por escritura)

`syncJsonMirror()` reescribía `aglaia_data.json` COMPLETO (lectura de las 3
tablas + serialización + write + rename) en **cada mutación** (8 puntos de
llamada). Su único consumidor era la hidratación legacy de una sola vez.
- Eliminado: función + 8 llamadas. `aglaia_data.json` ya no se genera.
- Conservado: `readLegacyJsonIfPresent()` — instalaciones pre-SQLite siguen migrando.
- Backups reales: `/api/database/backup` (nativo SQLite).

## 3. App.tsx: extracción ServerMetricsCard

`src/components/ServerMetricsCard.tsx` (presentacional, con `formatUptime`);
App queda en 1.533 líneas con el polling de métricas (el export usa el estado).

## Verificación

- tsc limpio · **207/207 tests** · build OK
- En vivo: smoke de TODOS los módulos (healthz, data ×3, taskQueue, orbiter,
  kernel ×2, integrations ×3, healers + gate 403, chat 400 ruta viva, speak 400
  ruta viva, creator); dispatcher cruzando módulos (taskQueue → executeWebTool →
  toolImplementations → `21*7 = 147`); misión manual `completed`; plan fallback OK;
  audit chain válida; **`aglaia_data.json` ya no se escribe**.
