# Fase 1 — Kernel Real en la UI

La UI deja de hablar **solo** con el kernel de teatro del navegador: ahora planifica y
ejecuta misiones contra el **kernel real del servidor** (guard del Covenant + Audit
Ledger + Trust Engine). Panel nuevo: **"Kernel Real — Servidor"** en el shell.

## Qué cambia

| Antes | Ahora |
|---|---|
| La UI no alcanzaba el planner LLM real (`llmPlanner.ts` existía y estaba probado, pero era inalcanzable por HTTP) | `POST /api/kernel/plan` expone el planner real (Gemini / openai-compatible) con catálogo = solo las tools que el dispatcher web ejecuta de verdad. Fallback: Mission Compiler heurístico |
| `POST /api/kernel/mission/execute` solo aceptaba `{ goal }` (compilación determinística) | Acepta también `{ steps: [{toolId, params}] }` — ejecuta el plan del LLM real, **siempre** paso a paso bajo `guardToolCall` (un `toolId` inventado por el LLM → `UNAVAILABLE`, nunca dispatch) |
| `getSystemInfo` mentía ("6.36GB VRAM", "3.28 TOPS NPU", "Discord, Telegram, Slack") | Métricas reales del proceso + integraciones realmente configuradas (env) |
| El prompt de diagnóstico inyectaba VRAM/NPU/latencia/encryption inventadas → el LLM repetía cifras falsas | Métricas reales vía el dispatcher + instrucción explícita de NO inventar cifras |
| Paneles del navegador sin etiqueta (parecían el kernel) | `SovereignKernelControl` etiquetado como **Simulación · kernel de navegador (teatro)** |

## Endpoints (todos bajo auth `/api/**` y rate-limit `missionRateLimit`)

- `POST /api/kernel/plan` `{ goal }` → `{ source: "llm"|"fallback", provider, steps: [{toolId, params}], error? }`
- `POST /api/kernel/mission/execute` `{ goal }` **o** `{ steps, plannedBy: "llm"|"manual" }`
  → `200 completed` / `403 halted (veto del Covenant)` / `422 failed`
- `GET /api/kernel/status` — orbe + Audit Ledger con `verifyChain`

## Verificación

- tsc limpio · tests 3 archivos nuevos (`missionRunner.planned`, `llmPlanner.web`, `kernelClient`)
- `npm audit` 0 vulnerabilidades (lockfile regenerado: sin el `tar` huérfano del S12)
- En vivo: plan con LLM/fallback, misión planificada completed, misión con secreto → 403 halted.

## Fase 2 (pendiente)

Retirar el kernel de teatro del navegador (~4.5k líneas): con este PR ya nada crítico
depende de él — el borrado pasa a ser mecánico y seguro.
