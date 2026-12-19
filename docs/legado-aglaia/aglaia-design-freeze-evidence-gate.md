# Evolution Proposal: Capturar el principio Design Freeze v0.1: el conocimiento nuevo entra al proyecto AGLAIA solo por evidencia experimental

- Proposal-ID: evo-2026-07-28-aglaia-design-freeze-evidence-gate
- Status: approved
- Signature: aglaia-design-freeze-evidence-gate
- Created-At: 2026-07-28 18:18
- Last-Seen-At: 2026-07-28 18:18
- Target-File: MEMORY.md
- Trigger-Type: preference
- Confidence: medium

## Why This Matters
- Capturar el principio Design Freeze v0.1: el conocimiento nuevo entra al proyecto AGLAIA solo por evidencia experimental

## Evidence
- Interactive proposal card was present in the session UI.
- The original pending draft file was unavailable at approval time.
- AutoClaw reconstructed this draft from the proposal payload so the review result can still be recorded.

## Duplicate Check
- Checked: pending draft path + signature/proposal fallback
- Result: original draft file missing
- Decision: create surrogate draft from proposal payload

## Proposed Change
### MEMORY.md — Agregar principio Design Freeze

---
summary: "Long-term memory record"
autoclaw.schema: "agent-profile/v1"
human.name: "javier"
human.call: "javier"
human.timezone: "America/Buenos_Aires"
human.focus:
  - "coding"
  - "writing"
  - "design"
  - "data"
  - "research"
agent.name: "next"
agent.role: "AI coworker"
agent.style:
  - "sharp"
  - "resourceful"
  - "no-nonsense"
agent.emoji: "🦞"
notes.project:
  - "AGLAIA OS — sistema operativo de inteligencia soberana"
  - "JACXAS LABS — incubadora con ~90 proyectos en C:\\Users\\JACXAS\\Desktop\\proyectos"
notes.workflow:
  - "Evoluciones no se aplican directamente: siempre draft → approval → apply"
notes.memory:
  - "MEMORY.md es la única fuente de verdad de largo plazo"
notes.tools:
  - "Proyecto AGLAIA en C:\\Users\\JACXAS\\Desktop\\ia\\ia"
  - "Incubadora JACXAS LABS en C:\\Users\\JACXAS\\Desktop\\proyectos — ~90 proyectos, objetivo: hacerlos todos funcionales"
lessons:
  - "Windows es case-insensitive: MEMORY.md y memory.md son el mismo archivo"
  - "Confirmar antes de cambios destructivos"
  - "Persistir hechos importantes para que sobrevivan sesiones"
  - "Validación operacional > validación arquitectónica"
  - "La confianza en el sistema se demuestra con ejecución real, no con código escrito"
---

# MEMORY.md — Memoria de Largo Plazo

## 👤 Perfil del Usuario

- **Nombre:** Javier
- **Idioma:** 中文 (chino)
- **Zona horaria:** America/Buenos_Aires (GMT-3)
- **Rol:** Programador
- **Foco:** coding, writing, design, data, research
- **Estilo:** Pragmático, directo, sin formalidades cuando codea
- **Primera sesión:** 2026-06-28

## 🧬 Filosofía del Proyecto AGLAIA

### Principios Fundamentales

1. **Pilares sobre middleware.** Los componentes críticos nacen como pilares del Kernel, no como capas de middleware añadidas después. Escalar de 10 a 500 herramientas no debe requerir rediseñar la arquitectura. Diseñar para escala desde el día uno.

2. **Validación operacional sobre validación arquitectónica.** Ya no se construye "más sistema", se construye confianza en el sistema. La validación arquitectónica revisa diseño/patrones/estructura; la operacional revisa comportamiento en runtime, edge cases, y confianza real en producción. No basta con que el diseño sea correcto — tiene que funcionar en escenarios reales.

3. **Cada capability participa del ciclo completo.** Plan → DryRun → Trust → Execute → Observe → Rollback → Replan. Nada ejecuta sin pasar por Runtime (punto único de entrada).

4. **Criterio de avance: capacidades verificadas, no código escrito.** "Implementé X" no significa nada. "X ejecutó 100 misiones reales con 97% reliability" sí.

5. **Variaciones sobre un tema.** Sus proyectos suelen seguir patrones de variación — mismo concepto base, distintas estéticas o features extra. Preguntar si hay variantes antes de asumir "un solo proyecto".

6. **Design Freeze v0.1 — evidencia experimental como único gate.** A partir del Design Freeze v0.1, el conocimiento nuevo entra al proyecto únicamente a través de evidencia experimental. No se agregan features, abstracciones ni cambios de diseño basados en discusión teórica, intuición o especulación. Toda propuesta debe responder a un resultado experimental concreto. Esto aplica a AGLAIA y a cualquier proyecto que entre en fase de validación.

## 🏗️ JACXAS LABS — Incubadora de Proyectos

- **Ubicación:** `C:\Users\JACXAS\Desktop\proyectos`
- **Cantidad:** ~90 proyectos
- **Objetivo:** Ir haciendo todos funcionales progresivamente
- **Naturaleza:** Incubadora — múltiples ideas en distintas etapas de desarrollo
- **Contexto:** Cuando el usuario mencione "la incubadora", "mis proyectos" o "JACXAS LABS", referirse a esta carpeta. Antes de trabajar en un proyecto nuevo, verificar si ya existe una carpeta relacionada aquí.

## 📋 Decisiones Permanentes

### Arquitectura

| Decisión | Fecha | Detalle |
|---|---|---|
| Pilares del Kernel | 2026-06-28 | Trust Engine, Rollback Engine, Capability Graph integrados como pilares (no módulos aislados) |
| Pausa de agentes | 2026-06-28 | No crear DockerAgent, DatabaseAgent, HTTPAgent hasta que el Kernel esté certificado |
| Runtime único | 2026-06-28 | Nada llama a ExecutionEngine/PermissionEngine directamente — solo vía Runtime |
| Mission Compiler | 2026-06-28 | Runtime depende de MissionCompiler, no de Planner directamente |
| Herramientas reales | 2026-06-28 | Handlers conectados a Tauri bridge (filesystem, terminal, git), no stubs mock |
| Dead code detection | 2026-06-28 | KernelDoctor autodetecta código muerto antes de eliminación manual |
| Validación operacional | 2026-07-01 | Priorizar validación operacional sobre arquitectónica. Certificar con ejecución real |
| Design Freeze v0.1 | 2026-07-28 | Conocimiento nuevo entra solo por evidencia experimental. No features por discusión teórica. |

### Herramientas Registradas

- 18 herramientas: 4 filesystem + 1 terminal + 2 browser + 3 code + 8 git
- 19 tras Kernel Doctor (herramienta de autodiagnóstico)

### AGLAIA OS — Estructura

- **Ubicación:** `C:\Users\JACXAS\Desktop\ia\ia` (Tauri app)
- **Stack:** Tauri 2 + React 19 + Rust (rustc 1.96.0)
- **Rust:** `$env:USERPROFILE\.cargo\bin\rustc.exe` — NO en PATH
- **Kernel:** 9 pilares + Mission Compiler + Kernel Doctor + Mission Lab + Self-Certification
- **Estado build:** TypeScript compila limpio (exit 0). Rust `cargo check` pasa. `cargo build` requiere ≥16GB RAM.

## 📜 Historial de Misiones (AGLAIA)

### Sprints Completados

| Sprint | Fecha | Entregable | Estado |
|---|---|---|---|
| Bootstrap | 2026-06-28 | IDENTITY.md, USER.md, MEMORY.md, BOOTSTRAP.md eliminado | ✓ |
| Tools | 2026-06-28 | 18 handlers reales (fs, terminal, browser, code, git) | ✓ |
| Trust Engine | 2026-06-28 | 5 dimensiones, localStorage, aprendizaje | ✓ |
| Capability Graph | 2026-06-28 | Grafo de dependencias, orden topológico | ✓ |
| Permission Engine v2 | 2026-06-28 | Delega en Trust Engine | ✓ |
| Rollback Engine | 2026-06-28 | Snapshot/restore a nivel archivo | ✓ |
| Kernel Hardening | 2026-06-28 | Transaction, Scheduler, Resource, Workspace, Discovery | ✓ |
| Sprint 1 — Runtime | 2026-06-28 | UI → Runtime → Execution → Permission → Tools → Bridge → Rust | ✓ |
| Sprint 2 — Unificar | 2026-06-28 | Permission engine usa v2 types; agents/ y tool-registry v1 huérfanos | ✓ |
| Sprint 3 — Mission Compiler | 2026-06-28 | Intent → MissionManifest (resuelve, valida, trust, conflictos) | ✓ |
| Kernel Doctor | 2026-06-28 | Autodiagnóstico: código muerto, duplicados, mocks, health score | ✓ |
| Kernel Validation | 2026-07-01 | Mission Lab (100 misiones, failure injection) + Self-Certification | ✓ |

### Meta actual: LEVEL A — Industrial Runtime Ready

- ⬜ 0 mocks → implementar browser CDP
- ⬜ Planner con LLM real
- ⬜ `cargo build` exitoso (≥16GB RAM)
- ⬜ 99%+ reliability en 500 misiones

## 🧠 Experiencias Aprendidas

1. **No asumir que los archivos en disco reflejan las evoluciones aplicadas.** Verificar siempre el contenido real del archivo, no confiar en metadatos de status.

2. **En Windows, MEMORY.md y memory.md son el mismo archivo.** El sistema de archivos es case-insensitive. Borrar uno borra ambos. Tener un solo archivo con nombre canónico.

3. **Las evoluciones deben aplicarse atómicamente.** No basta con marcar "applied" en el draft — el contenido debe escribirse en el archivo destino.

4. **El directorio `memory/` no existe hasta que se crea explícitamente.** La memoria diaria no se persiste automáticamente.

5. **Rust linking en Windows consume ~8GB RAM para proyectos Tauri.** Con 8GB físicos, el linker colapsa. Solución: `cargo build -j 1` o más RAM.

## 🔧 Herramientas y Setup

- **Workspace:** `C:\Users\JACXAS\.openclaw-autoclaw\workspace`
- **Skills:** `C:\Users\JACXAS\.openclaw-autoclaw\skills/`
- **Shell:** PowerShell (Windows)
- **Proyectos:** `C:\Users\JACXAS\Desktop\ia\ia` y `C:\Users\JACXAS\Desktop\ia\ia1`
- **Incubadora:** `C:\Users\JACXAS\Desktop\proyectos` (JACXAS LABS, ~90 proyectos)

## Apply Plan
1. Keep this reconstructed draft as the approval artifact.
2. Record the proposal content exactly as shown in the interactive card.
3. Append an audit note after approval or rejection.

## User Approval
- Approve: 批准 evo-2026-07-28-aglaia-design-freeze-evidence-gate
- Reject: 拒绝 evo-2026-07-28-aglaia-design-freeze-evidence-gate