# Rescate: `aglaia-os` (AGLAIA OS Tauri, junio 2026)

Material recuperado del disco dañado de Javier y subido a Google Drive el 2026-12-18/19
(commit único "Snapshot inicial de AGLAIA OS (kernel local con Tauri)" por jacxas@gmail.com,
tomado de `F:\Users\JACXAS\Desktop\proyectos\ia\ia`). Como dice el propio mensaje de commit:
**"Nada de esto existe en github.com/jacxas/Aglaia"** — es decir, es el ancestro perdido del skin web.

## Contenido de esta carpeta

| Carpeta | Qué es |
|---|---|
| `root/` | Árbol raíz del proyecto Tauri tal como estaba en Drive: `App.tsx` (**consola del kernel, 818 líneas, encoding reparado**, el original con mojibake quedó en `App.tsx.mojibake-original`), `index.css` (**tokens reales de la identidad etiqueta negra**), `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`, `main.tsx`, `orbiter-core.ts`, `cn.ts`, `build-rust.ps1`, `.gitignore` |
| `kernel/` | Los 14 módulos **VIVOS** del kernel según el Kernel Doctor: runtime, execution-engine, planner, permission-engine, trust-engine (22 kB), mission-compiler, capability-graph, tool-registry.v2, event-bus, audit-ledger, policy-engine, redaction-engine, orb-router, tauri-bridge, kernel-doctor |
| `design-snapshot-2026-06-27/` | Snapshot anterior (27-06-2026, extraído de `aesthetic-ai-chatbot-dashboards.zip`) con la variante temprana: incluye los 4 agents (browser/code/desktop/memory), sandbox-runtime, tool-registry v1 y un `App.tsx` sin mojibake de 49,5 kB |
| `git-metadata/` | `COMMIT_EDITMSG` (mensaje del snapshot) y `logs-HEAD.txt` (reflog: commit inicial + amend, 2026-12-18) |
| `DEAD-CODE-REPORT-original.md` | Informe del Kernel Doctor (2026-07-01): cadena viva vs 17 módulos muertos (38% del kernel) |
| `aesthetic-ai-chatbot-dashboards.zip` | El zip de diseño original, intacto |

## Identidad "etiqueta negra" — tokens REALES (de `root/index.css`)

```css
:root {
  --color-gold: #d4af37;        /* acento principal */
  --color-gold-bright: #f9e2af; /* highlight */
  --color-obsidian: #050505;    /* fondo base */
  --color-graphite: #1a1a1a;    /* paneles */
  --color-ivory: #fffff0;       /* texto */
}
/* Fuentes: Cinzel (títulos), Cormorant Garamond (cuerpo), Inter (UI) */
/* Clases: .glass (glassmorphism oro), .animate-float, .pulse-gold */
/* Gradientes del orbe (App.tsx Tauri): gold_liquid/graphite/bronze_sealed/
   opal_iridescent/red_error/divided — mismo vocabulario que VisualOrbe.tsx del skin web */
```

## Hallazgo clave para la Fase 2 del plan de auditoría

El kernel Tauri tiene **implementado y conectado** justo lo que al skin web le falta:

- `runtime.ts`: punto único de entrada (el skin web llama handlers directo).
- `permission-engine.ts`: delega en trust-engine + policy-engine, con sensitivity levels (PUBLIC/PRIVATE/SECRET) y orb modes (GOLD/GRAPHITE/BIFRONTAL/SANDBOX).
- `execution-engine.ts`: ciclo Plan → Trust → Execute → Observe con observaciones reales.
- `redaction-engine.ts`: sanitiza secretos antes de salir del contexto (el skin web manda `history` crudo).
- `mission-compiler.ts` + `capability-graph.ts`: compilación de intención → plan validado contra grafo de dependencias.

**Vía de porting recomendada:** estos módulos son TypeScript puro sin dependencias de Tauri
(solo `tauri-bridge.ts` toca APIs del shell). Pueden adoptarse en el backend Express del skin
web reemplazando `tauri-bridge` por un bridge Node, y conectar `/api/chat` al `runtime`.
Eso implementa la Fase 2 ("que la promesa sea verdad") con código ya escrito y probado en su día,
en lugar de construirlo desde cero.

## Estado del código

- `App.tsx` (Tauri, 19-08-2026) tenía **doble encoding** (UTF-8 → cp1252 → UTF-8). Reparado con
  doble pasada inversa; quedaron 4 caracteres irrecuperables (U+FFFD). El snapshot del zip está limpio.
- El `.git` completo quedó en Drive con ~cientos de objetos sueltos (sin packfile). No se bajó:
  la historia es de un solo commit, y todos los archivos de trabajo ya están acá.
- No se bajó `src-tauri/` (Rust: main.rs, tauri.conf.json, gen/android con iconos mipmaps).
  Si hace falta compilar el shell de escritorio, pedirlo de Drive.
