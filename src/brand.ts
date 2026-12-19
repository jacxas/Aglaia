/**
 * AGLAIA — Fuente única de identidad de marca (white-label).
 *
 * Los valores provienen del material legado recuperado (docs/legado-aglaia/aglaia-os/root/index.css,
 * index.css ORIGINAL del AGLAIA OS Tauri de junio 2026), no son estimaciones.
 *
 * Para reutilizar el skin con otra identidad: editar SOLO este archivo + los tokens de
 * src/index.css. La estructura de la UI no debe llevar colores ni nombres incrustados.
 */

export const BRAND = {
  name: "Aglaia",
  /** Título de la consola (pestaña del navegador y encabezado). */
  title: "Aglaia — Consola de IA Soberana",
  tagline: "Inteligencia soberana de etiqueta negra",
  /** Emoji/sello heredado del linaje (AutoClaw → Aglaia). */
  seal: "🦞",

  /** Paleta oficial "etiqueta negra" (valores reales del index.css original). */
  palette: {
    gold: "#d4af37",
    goldBright: "#f9e2af",
    obsidian: "#050505",
    graphite: "#1a1a1a",
    ivory: "#fffff0",
  },

  /** Tipografía del linaje: Cinzel (títulos) + Cormorant Garamond (cuerpo) + Inter (UI). */
  fonts: {
    title: "Cinzel",
    display: "Cormorant Garamond",
    sans: "Inter",
    mono: "JetBrains Mono",
  },

  /**
   * Materiales del orbe y su semántica de sensibilidad (OrbRouter del kernel):
   * el color del orbe comunica qué clase de datos maneja la operación en curso.
   */
  orbMaterials: {
    gold_liquid: "Oro — conectado / datos públicos (frontera de red)",
    graphite: "Grafito — local hermético / datos privados",
    bronze_sealed: "Bronce — esperando permiso / bloqueado",
    opal_iridescent: "Ópalo — completado con éxito",
    red_error: "Rojo — error",
    divided: "Bifrontal — dividido local+red",
    sandbox_purple: "Violeta — sandbox aislado",
  } as Record<string, string>,
} as const;

export type Brand = typeof BRAND;
