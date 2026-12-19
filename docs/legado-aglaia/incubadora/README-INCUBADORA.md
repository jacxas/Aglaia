# Variantes de la incubadora (JACXAS LABS) — referencia de diseño

Fuente: zips de Drive exportados de AI Studio el 2026-06-28 (mismo lote que el skin Aglaia).
Todos comparten el stack base `react-vite-tailwind` (React 19 + TW v4 + Vite 7).

| Carpeta | Qué es | Notas |
|---|---|---|
| `automated-ai-project-launcher/` | **NEXUS v25 · Root Orchestrator** (29 archivos): lanzador de proyectos con vistas Discover/Library/Security/Terminal, `CursorOrb`, `OrganicCanvas`, `ManifestDrawer`, `useInstaller` | El más rico. Su vista `Security` menciona kernel/covenant → concepto hermano del Permission Covenant |
| `connector-capability-mapping-engine/` | UI framer-motion para mapear conectores↔capacidades (11 archivos) | Conceptualmente es el primo del Capability Graph |
| `create-dashboard-from-archive/` | Dashboard con recharts (21 archivos, íconos Crown/Dna/Brain) | Referencia para el "dashboard de Aglaia" si se retoma |
| `modular-llm-agent-framework/` | Landing/sections pequeña (9 archivos) | Menor valor |

## Valor para el proyecto

- **Referencia estética white-label**: 4 estéticas hermanas para contrastar contra la etiqueta negra.
- **Patrones UI reutilizables**: `CursorOrb` (orbe que sigue el cursor), `OrganicCanvas`, `ManifestDrawer`, stream-text — candidatos si la UI de Aglaia crece.
- No son código del kernel ni del skin actual: solo referencia.

## ZIPs de Drive NO descargados (decisión)

- **`proyectos.zip` (3,5 GB, 2026-12-19)**: excede el límite de descarga por archivo (~100 MB). Si se necesita algo de adentro, extraer y subir esa pieza específica.
- `fxutury-0.1.0-win.zip` (34 MB): build Windows sin relación conocida con Aglaia; si es una build del AGLAIA OS, avisar y se descarga.
- `buscador-infinit-os-v3.0.0-chrome.zip` y el lote grande de junio: otros proyectos de la incubadora (buscador Tor/extensiones), sin relación con Aglaia.
- `backup_2020-*.zip` y anteriores: archivos personales antiguos.
