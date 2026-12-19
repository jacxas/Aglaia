# Evolution Proposal: Javier decidió pausar nuevos agentes (Docker, Database, HTTP) y consolidar el Kernel de AGLAIA OS. Registrar esta decisión para no proponer agentes nuevos hasta que él retome esa fase.

- Proposal-ID: evo-2026-06-28-aglaia-pause-agents-consolidate-kernel
- Status: applied
- Signature: aglaia-pause-agents-consolidate-kernel
- Created-At: 2026-06-28 15:56
- Last-Seen-At: 2026-06-28 15:56
- Target-File: MEMORY.md
- Trigger-Type: preference
- Confidence: medium

## Why This Matters
- Javier decidió pausar nuevos agentes (Docker, Database, HTTP) y consolidar el Kernel de AGLAIA OS. Registrar esta decisión para no proponer agentes nuevos hasta que él retome esa fase.

## Evidence
- Interactive proposal card was present in the session UI.
- The original pending draft file was unavailable at approval time.
- AutoClaw reconstructed this draft from the proposal payload so the review result can still be recorded.

## Duplicate Check
- Checked: pending draft path + signature/proposal fallback
- Result: original draft file missing
- Decision: create surrogate draft from proposal payload

## Proposed Change
### MEMORY.md — Decisión AGLAIA: pausar agentes, consolidar Kernel

# MEMORY.md — Memoria de largo plazo de Nexo

## Preferencias de Javier

### Arquitectura de software
- **Pilares sobre middleware:** Prefiere que los componentes críticos de un sistema nazcan como pilares fundamentales integrados en el Kernel, no como capas de middleware añadidas después. La razón: escalar de 10 a 500 herramientas no debería requerir rediseñar la arquitectura. Diseñar para escala desde el día uno.
- **Variaciones sobre un tema:** Sus proyectos suelen seguir patrones de variación — mismo concepto base, distintas estéticas o features extra. No asumir que un proyecto es "uno solo"; preguntar si hay variantes planeadas.

### Estilo de trabajo
- Pragmático, directo, sin formalidades cuando está codeando.
- Prefiere que tome iniciativa técnica en lugar de esperar instrucciones paso a paso.
- Múltiples proyectos en paralelo en `C:\Users\JACXAS\Desktop\proyectos`.

### Proyecto activo
- **AGLAIA OS** (`C:\Users\JACXAS\Desktop\ia\ia`): Sistema operativo de inteligencia soberana. Tauri 2 + React 19 + Rust. Kernel con 9 pilares: Planner, Capability Graph, Execution Engine, Trust Engine, Permission Engine, Rollback Engine, Audit Ledger, Runtime/Agents, Orb Router.

## Decisiones técnicas registradas
- Trust Engine, Rollback Engine y Capability Graph se integraron como pilares del Kernel, no como módulos aislados — por preferencia explícita de Javier.
- Las herramientas usan handlers reales conectados al bridge Tauri (filesystem, terminal, git), no stubs mock.
- 18 herramientas registradas: 4 fs + 1 terminal + 2 browser + 3 code + 8 git.
- **2026-06-28 — Pausa de agentes, consolidación del Kernel:** Javier decidió frenar la creación de nuevos agentes (Docker Agent, Database Agent, HTTP Agent) durante unos días y enfocarse en consolidar el Kernel. Núcleo ya consolidado: Planner, Execution Engine, Capability Graph, Trust Engine, Permission Engine. No proponer ni iniciar nuevos tipos de agentes hasta que él indique que se retoma esa fase.

## Apply Plan
1. Keep this reconstructed draft as the approval artifact.
2. Record the proposal content exactly as shown in the interactive card.
3. Append an audit note after approval or rejection.

## User Approval
- Approved by user: "批准 evo-2026-06-28-aglaia-pause-agents-consolidate-kernel"
- Applied at: 2026-06-28 15:56
- Result: MEMORY.md updated with agent pause decision + kernel consolidation rule