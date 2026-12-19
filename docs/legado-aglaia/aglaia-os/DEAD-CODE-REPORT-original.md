# AGLAIA Kernel — Dead Code Report (Kernel Doctor, 2026-07-01)

*Documento original exportado desde Google Docs (DEAD-CODE-REPORT.md del snapshot).*

## Cadena Viva
App.tsx
  ├── runtime.ts
  │   ├── execution-engine.ts → planner, permission-engine, trust-engine, tool-registry.v2
  │   ├── mission-compiler.ts → capability-graph, tool-registry.v2, event-bus
  │   ├── tool-registry.v2.ts
  │   ├── permission-engine.ts → trust-engine, event-bus, policy-engine
  │   ├── event-bus.ts
  │   └── audit-ledger.ts
  ├── tools/index.ts → filesystem, terminal, browser, code, git tools
  ├── policy-engine.ts
  ├── orb-router.ts
  └── redaction-engine.ts

## Módulos DEAD (0 importers desde cadena viva)

| # | Módulo | Bytes | Razón |
|---|---|---|---|
| 1 | kernel/auto-claw-loop.ts | 10,103 | Nunca importado |
| 2 | kernel/sandbox-runtime.ts | 2,522 | Nunca importado |
| 3 | kernel/capability-discovery.ts | 5,774 | Nunca importado |
| 4 | kernel/kernel-scheduler.ts | 7,479 | Nunca importado |
| 5 | kernel/kernel-transaction.ts | 6,436 | Nunca importado |
| 6 | kernel/resource-manager.ts | 6,696 | Nunca importado |
| 7 | kernel/workspace-manager.ts | 8,175 | Nunca importado |
| 8 | orbiter/orbiter-core.ts | 18,678 | Nunca importado |
| 9 | kernel/agents/browser-agent.ts | 3,420 | Nunca importado |
| 10 | kernel/agents/code-agent.ts | 4,069 | Nunca importado |
| 11 | kernel/agents/desktop-agent.ts | 6,004 | Nunca importado |
| 12 | kernel/agents/memory-agent.ts | 4,221 | Nunca importado |
| 13 | kernel/self-certification.ts | 9,448 | Nunca importado |
| 14 | kernel/kernel-validator.ts | 9,975 | Nunca importado |
| 15 | kernel/kernel-doctor.ts | 7,835 | Se auto-registra pero nadie lo importa |
| 16 | kernel/rollback-engine.ts | 7,367 | Solo importado por dead modules |
| 17 | kernel/tool-registry.ts (v1) | 2,823 | Solo importado por dead agents |

**Totales:** 17 módulos muertos · 120,728 bytes (~118 KB) · 38% del código total del kernel

## Módulos VIVOS (cadena conectada a App.tsx)

| Módulo | Bytes | Importers |
|---|---|---|
| App.tsx | 43,705 | (entry point) |
| kernel/runtime.ts | 6,303 | App.tsx |
| kernel/execution-engine.ts | 7,082 | runtime |
| kernel/planner.ts | 8,075 | execution-engine, runtime |
| kernel/permission-engine.ts | 8,067 | execution-engine, runtime |
| kernel/trust-engine.ts | 22,346 | execution-engine, permission-engine, mission-lab, kernel-validator |
| kernel/mission-compiler.ts | 10,272 | runtime, mission-lab, mission-recorder, kernel-validator |
| kernel/capability-graph.ts | 12,420 | mission-compiler |
| kernel/tool-registry.v2.ts | 3,316 | 15 importers |
| kernel/event-bus.ts | 2,743 | 18 importers |
| kernel/audit-ledger.ts | 3,671 | 10 importers |
| kernel/policy-engine.ts | 5,797 | permission-engine, trust-engine, App.tsx |
| kernel/redaction-engine.ts | 6,759 | App.tsx |
| kernel/orb-router.ts | 4,151 | App.tsx |
| kernel/tauri-bridge.ts | 4,151 | 7 importers (tools + rollback + workspace) |
| kernel/tools/index.ts | 1,119 | App.tsx |
| kernel/tools/filesystem-tools.ts | 3,480 | index |
| kernel/tools/terminal-tools.ts | 1,468 | index |
| kernel/tools/browser-tools.ts | 2,178 | index |
| kernel/tools/code-tools.ts | 4,103 | index |
| kernel/tools/git-tools.ts | 9,300 | index |
| kernel/mission-lab.ts | 12,633 | self-certification (DEAD) |
| kernel/mission-recorder.ts | 6,652 | mission-lab, self-certification (ambos DEAD) |

## Notas
- mission-lab y mission-recorder están técnicamente vivos por import chain, pero sus únicos consumers son self-certification.ts que está DEAD. Si se elimina self-certification, mission-lab y mission-recorder también quedan huérfanos.
- kernel-doctor se auto-registra en tool-registry.v2 al import del archivo, pero nadie importa el archivo.
- tauri-bridge es importado por rollback-engine y workspace-manager (ambos DEAD), pero también por los tools reales (vivos).
