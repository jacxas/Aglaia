# Fase 2 — Adiós al kernel de teatro

Ejecuta la Fase 2 del roadmap (`docs/AUDITORIA-2026-12-21.md`): el navegador ya no
instancia ningún kernel gemelo. **Un solo kernel: el del servidor.**

## Eliminado (4.458 líneas netas, 57 insertions / 4458 deletions)

| Pieza | Líneas | Qué era |
|---|---|---|
| `SovereignKernelControl.tsx` | 953 | Instanciaba `DesktopAgent`/`MemoryAgent`/`ReasonerEngine`/`PermissionEngine` EN EL NAVEGADOR |
| `MicrokernelVisualizer.tsx` | 860 | "DAG visualizer" que fingía ejecutar pasos vía `/api/orbiter/simulate-step` |
| `OrbiterPlayground.tsx` | 681 | Playground del kernel de teatro (mismo endpoint simulado) |
| `PermissionCovenantEngine.tsx` | 499 | Motor de permisos decorativo (no protegía nada real) |
| `ToolRegistryManifesto.tsx` | 484 | Manifiesto estático del registro muerto |
| `SimulationPlatform.tsx` | 381 | Simulador de webhooks falsos (Discord/Slack) |
| `/api/orbiter/simulate-step` | ~35 | **Fabricaba logs con duraciones aleatorias** (`45 + random*140` ms) que envenenaban el ledger y al LLM |
| `/api/simulate-webhook` | ~24 | Endpoint de mensajes falsos (solo lo usaba el simulador) |
| `App.tsx` (gauge NPU/VRAM + sliders + historias falsas + handlers muertos) | ~350 | Sliders de "VRAM Load Simulator"/"NPU Load Simulator", gráficos de tendencia inventados, export que incluía telemetría falsa |

## Lo que reemplaza a cada cosa

| Teatro | Real (ya existía del PR #23) |
|---|---|
| Kernel del navegador simulando misiones | **Kernel Real — Servidor**: planificación con LLM + ejecución bajo el Covenant + Audit Ledger |
| PermissionEngine del navegador (decorativo) | `PermissionEngine` del servidor con roles (Creador incluido) |
| Sliders de VRAM/NPU + gráficos de tendencia | Card **"Server Metrics — Real"**: métricas del proceso cada 15s vía `getSystemInfo` |
| `simulate-step` fabricando logs | Paso a paso real con `durationMs` medidos y sellados en el ledger |
| Simulador de webhooks | Chat real (`InteractiveConsole`) + Telegram real |
| Orbe con material cambiado por paneles falsos | **El orbe visual refleja el `orb-router` REAL** (`RealKernelPanel` → `onOrbMaterial`) |

## Lo que NO se tocó (compartido y real)

`orbiter_kernel.ts`, `orbiter.ts`, `orbiterKernelExtensions.ts` — el kernel vive en el
servidor: `/api/orbiter/tools`, `/api/orbiter/enrich`, PermissionEngine, autoHeal y el
planner consumen sus tipos y clases. El "kernel de teatro" era su instancia gemela en
el navegador; esa ya no existe.

## Verificación

- `tsc` limpio · **202/202 tests** · build OK · bundle 893 kB (−160 kB ≈ −15% vs. los 1.05 MB originales de la auditoría)
- En vivo: `/api/orbiter/simulate-step` y `/api/simulate-webhook` → **404**; `/api/kernel/status` y `/api/orbiter/tools` vivos; UI carga con métricas reales.
