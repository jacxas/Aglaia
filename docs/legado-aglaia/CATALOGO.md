# Catálogo del material legado de AGLAIA

Fuente: archivos recuperados del disco viejo de Javier — lote 1 (2026-11-16, adjuntos) y lote 2 (2026-12-19, Google Drive, carpeta `aglaia-os` completa).
Ubicación en el workspace: `docs/legado-aglaia/`.

## Lote 1 — Propuestas de evolución + arte (adjuntos del chat)

| Archivo | Qué es | Valor real |
|---|---|---|
| `aglaia-design-freeze-evidence-gate.md` | Propuesta de evolución (2026-07-28, aprobada) del asistente AutoClaw. Incluye el contenido casi completo de **MEMORY.md**: filosofía del proyecto, 9 pilares del Kernel, decisiones permanentes, historial de sprints | ⭐⭐⭐ La constitución del proyecto |
| `aglaia-operational-validation.md` | Propuesta (2026-06-29, aprobada): **"validación operacional > arquitectónica"** | ⭐⭐ Principio rector |
| `aglaia-pause-agents-consolidate-kernel.md` | Propuesta (2026-06-28, aplicada): pausar agentes nuevos y consolidar el Kernel | ⭐ Contexto histórico |
| `*.approved.json` / `*.owner.json` (6) | Recibos HMAC de aprobación (pares duplicados) | ⭐ Solo trazabilidad |
| `bin-aglaia-os.json` / `lib-aglaia_os_lib.json` | Fingerprints de compilación Rust — confirman stack **Tauri 2 + tokio + serde** | ⭐ Prueba de origen |
| `aglaia-obsidian-kernel.jpg` | Arte conceptual de la identidad **"etiqueta negra"**: orbe de oro líquido sobre obsidiana | ⭐⭐⭐ Referencia visual canónica |

## Lote 2 — El proyecto Tauri completo (`aglaia-os/`, ver `aglaia-os/README-LEGADO.md`)

| Ruta | Qué es | Valor real |
|---|---|---|
| `aglaia-os/root/App.tsx` | **La interfaz etiqueta negra**: consola del kernel (6 tabs: Execution Engine, Orb Router, Redaction, Tool Registry, Audit Ledger, Sandbox), 818 líneas, encoding reparado | ⭐⭐⭐ |
| `aglaia-os/root/index.css` | **Tokens reales de la identidad**: oro `#d4af37`, obsidiana `#050505`, grafito `#1a1a1a`, marfil `#fffff0`; fuentes Cinzel + Cormorant Garamond + Inter; `.glass`, `.pulse-gold` | ⭐⭐⭐ Base del `brand.ts`/theming |
| `aglaia-os/kernel/*.ts` (14) | El kernel REAL conectado: runtime, execution-engine, planner, permission-engine, trust-engine, mission-compiler, capability-graph, tool-registry.v2, event-bus, audit-ledger, policy-engine, redaction-engine, orb-router, tauri-bridge | ⭐⭐⭐ Implementa lo que al skin web le falta (Fase 2) |
| `aglaia-os/design-snapshot-2026-06-27/` | Snapshot temprano completo (25 archivos, del zip de diseño): incluye los 4 agents y `App.tsx` limpio | ⭐⭐ |
| `aglaia-os/DEAD-CODE-REPORT-original.md` | Kernel Doctor (2026-07-01): cadena viva + 17 módulos muertos (38%) | ⭐⭐ Mapa de qué confiar |
| `aglaia-os/git-metadata/` | Mensaje y reflog del commit-rescate (2026-12-18) | ⭐ Procedencia |
| `aglaia-os/aesthetic-ai-chatbot-dashboards.zip` | Zip de diseño original intacto | ⭐ |

## ADN de la identidad "etiqueta negra" (ahora con valores reales)

- **Paleta (tokens reales de `index.css`):** oro `#d4af37`, oro brillante `#f9e2af`, obsidiana `#050505`, grafito `#1a1a1a`, marfil `#fffff0`. (Corrige la inferencia anterior del catálogo: era `#D9A441` estimado, el real es `#d4af37`.)
- **Tipografía:** Cinzel (títulos), Cormorant Garamond (cuerpo), Inter (UI) — el skin web ya usa Cormorant + Inter + JetBrains Mono; le falta Cinzel.
- **Motivos:** glassmorphism con borde oro (`.glass`), animaciones `float` / `pulse-gold`, orbe con materiales `gold_liquid` / `graphite` / `bronze_sealed` / `opal_iridescent` / `red_error` / `divided` (vocabulario idéntico al `VisualOrbe.tsx` web — linaje directo confirmado).
- **Semántica de colores por sensibilidad:** GOLD = público, GRAPHITE = privado, BIFRONTAL = mixto, SANDBOX = aislado; el color del orbe comunica el nivel de sensibilidad de la operación.

## Filosofía registrada del proyecto (de MEMORY.md)

1. **Pilares sobre middleware** — los componentes críticos nacen como pilares del Kernel. Diseñar para escala (10 → 500 herramientas) desde el día uno.
2. **Validación operacional > arquitectónica** — la confianza se demuestra con ejecución real, no con código escrito. *(Este informe aplica ese principio: todo se verificó ejecutando.)*
3. **Ciclo completo por capability:** Plan → DryRun → Trust → Execute → Observe → Rollback → Replan. Nada ejecuta fuera del Runtime.
4. **Avance = capacidades verificadas**, no código escrito.
5. **Variaciones sobre un tema** — mismo concepto base, distintas estéticas/features. (El skin web es la variante web del AGLAIA OS Tauri; confirmado por el linaje de código.)
6. **Design Freeze v0.1** — el conocimiento nuevo entra solo por evidencia experimental; nada por discusión teórica.

## Mapa pilares del Kernel original → estado en el skin web (actualizado con lote 2)

| Pilar (AGLAIA OS Tauri) | Código original | Estado en el skin web |
|---|---|---|
| Runtime único | ✅ `kernel/runtime.ts` (6,3 kB) | ❌ el skin llama handlers directo desde cada ruta |
| Execution Engine | ✅ `kernel/execution-engine.ts` (7,1 kB) | ⚠️ `/api/tools/execute` con if/else plano |
| Planner | ✅ `kernel/planner.ts` (8,1 kB) | ⚠️ `llmPlanner.ts` nuevo en PR #17 (revisar similitud) |
| Permission Engine | ✅ `kernel/permission-engine.ts` (8,1 kB, con trust+policy) | ⚠️ `PermissionEngine.ts` web existe pero desconectado del chat |
| Trust Engine | ✅ `kernel/trust-engine.ts` (22,3 kB) | ❌ no existe en el skin web |
| Mission Compiler | ✅ `kernel/mission-compiler.ts` (10,3 kB) | ❌ |
| Capability Graph | ✅ `kernel/capability-graph.ts` (12,4 kB) | ❌ |
| Policy Engine | ✅ `kernel/policy-engine.ts` (5,8 kB) | ⚠️ versión web simplificada |
| Redaction Engine | ✅ `kernel/redaction-engine.ts` (6,8 kB) | ❌ el skin manda `history` crudo |
| Audit Ledger | ✅ `kernel/audit-ledger.ts` (3,7 kB) | ⚠️ `agent_logs` SQLite (techo 250 filas) |
| Orb Router | ✅ `kernel/orb-router.ts` (4,2 kB) | ⚠️ `VisualOrbe` solo visual, sin routing por sensibilidad |
| Event Bus | ✅ `kernel/event-bus.ts` (2,7 kB) | ✅ `SovereignEventBus` web |
| Rollback Engine | ⚠️ DEAD en el original (7,4 kB) | ✅ healers de PR #17 con backup/rollback |
| Agents (4) | ⚠️ DEAD en el original | ⚠️ `desktopHandlers.ts` (PR #17) los reemplaza mejor |

## Qué falta aún / disponible en Drive sin bajar

- `src-tauri/` completo (main.rs Rust, tauri.conf.json, gen/android con iconos mipmaps) — en Drive.
- `.git/objects` sueltos (~cientos) — historia de un solo commit, no bajada.
- `App.tsx.bak-20260818230251` (versión 01-07-2026) — en Drive.
- Módulos DEAD del kernel (auto-claw-loop, scheduler, transaction, resource-manager, workspace-manager, rollback-engine, self-certification, kernel-validator, mission-lab, mission-recorder, capability-discovery, sandbox-runtime) — en Drive; los del snapshot zip ya están acá.

*Última actualización: 2026-12-19, por la auditoría en curso.*

## Lote 3 — Variantes de la incubadora (2026-12-19, Drive)

Carpeta `incubadora/` con 4 exports AI Studio del 28-06-2026 (mismo stack que el skin): NEXUS v25 (launcher con CursorOrb/Security-covenant), connector-capability-mapping-engine, create-dashboard-from-archive (referencia dashboard), modular-llm-agent-framework. Detalles en `incubadora/README-INCUBADORA.md`.

**Notas de la pasada completa por Drive:**
- `proyectos.zip` (3,5 GB): la subida grande del disco — excede el límite de descarga (100 MB/archivo). Para piezas específicas: extraer y subir por separado.
- El resto de zips en Drive son otros proyectos de la incubadora o archivos personales antiguos (catalogados en `incubadora/README-INCUBADORA.md`).
- El material valioso de `aglaia-os` ya estaba íntegro desde el lote 2 (root, kernel vivo, snapshot, git-metadata).
