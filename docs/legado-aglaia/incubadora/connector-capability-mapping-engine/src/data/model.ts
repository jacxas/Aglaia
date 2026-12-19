/**
 * Capacitas — Dimensional Diagnostic Engine
 *
 * Core insight: The real value isn't "which tools do you use?"
 * It's "which dimensions of your organization can you actually see?"
 *
 * Most companies are blind to critical dimensions:
 * - They know who pays (Stripe) but not how they use the product (Mixpanel)
 * - They have emails (Gmail) but not the real conversations (Gong)
 * - They have code (GitHub) but not the operational reality (Datadog)
 *
 * The diagnostic reveals organizational blindness.
 */

// ── DIMENSIONS ──────────────────────────────────────────────
// Each dimension is a lens on the organization that is only
// visible when the right connector(s) exist.

export type Dimension = {
  id: string;
  name: string;
  icon: string;
  whatItReveals: string;
  blindWithout: string;
  category: "visibility" | "depth" | "infrastructure";
  hiddenByDefault: boolean; // true = most companies don't connect this
};

export const DIMENSIONS: Dimension[] = [
  {
    id: "time",
    name: "Tiempo",
    icon: "⏰",
    whatItReveals: "Reuniones reales, frecuencia de clientes, ciclos comerciales, carga operativa",
    blindWithout: "No sabes cuánto tiempo real dedican tus equipos y clientes a cada proceso",
    category: "visibility",
    hiddenByDefault: true,
  },
  {
    id: "knowledge",
    name: "Conocimiento",
    icon: "📚",
    whatItReveals: "Memoria organizacional, decisiones documentadas, specs técnicas, tribal knowledge",
    blindWithout: "La empresa pierde memoria: cada vez que alguien se va, se lleva contexto",
    category: "depth",
    hiddenByDefault: true,
  },
  {
    id: "money",
    name: "Dinero",
    icon: "💰",
    whatItReveals: "Impacto financiero real, contabilidad, P&L, costos por proyecto, runway",
    blindWithout: "Sabes quién paga (Stripe) pero no el impacto real en tu P&L",
    category: "visibility",
    hiddenByDefault: true,
  },
  {
    id: "usage",
    name: "Uso real",
    icon: "🔬",
    whatItReveals: "Cómo se usa el producto, funnels, retención, features que fallan, patrones de comportamiento",
    blindWithout: "Sabes quién paga pero no cómo usa tu producto — estás a ciegas sobre el producto",
    category: "depth",
    hiddenByDefault: true,
  },
  {
    id: "conversations",
    name: "Conversaciones reales",
    icon: "🎙️",
    whatItReveals: "Objeciones de ventas, feedback real, lenguaje del cliente, patrones de objeción",
    blindWithout: "Los datos de CRM son resúmenes. Las verdaderas conversaciones están perdidas",
    category: "depth",
    hiddenByDefault: true,
  },
  {
    id: "identity",
    name: "Identidad",
    icon: "🪪",
    whatItReveals: "Quién accede a qué, quién usa qué herramienta, dependencias humanas, mapa de riesgo",
    blindWithout: "No sabes quién es indispensable ni dónde están los cuellos de botella humanos",
    category: "infrastructure",
    hiddenByDefault: true,
  },
  {
    id: "operations",
    name: "Operación técnica",
    icon: "📡",
    whatItReveals: "Errores, tiempos de respuesta, interrupciones, degradación de procesos digitales",
    blindWithout: "No sabes cómo funciona realmente tu operación técnica — solo sabes cuando algo explota",
    category: "infrastructure",
    hiddenByDefault: true,
  },
  {
    id: "support",
    name: "Soporte",
    icon: "🎧",
    whatItReveals: "Problemas recurrentes, clientes en riesgo, cuellos de botella, calidad del servicio",
    blindWithout: "Tienes ventas pero no trazabilidad — no sabes qué clientes están a punto de irse",
    category: "visibility",
    hiddenByDefault: false,
  },
  {
    id: "communication",
    name: "Comunicación",
    icon: "💬",
    whatItReveals: "Flujo de información, canales activos, velocidad de respuesta interna",
    blindWithout: "No hay visibilidad de cómo fluye la información entre equipos",
    category: "visibility",
    hiddenByDefault: false,
  },
  {
    id: "code",
    name: "Código",
    icon: "🐙",
    whatItReveals: "Actividad de desarrollo, calidad, velocidad de entrega, deuda técnica",
    blindWithout: "No sabes qué tan rápido evoluciona tu producto técnicamente",
    category: "depth",
    hiddenByDefault: false,
  },
  {
    id: "payments",
    name: "Pagos",
    icon: "💳",
    whatItReveals: "Revenue, churn, suscripciones, tickets promedio, LTV",
    blindWithout: "No tienes visibilidad de tu máquina de revenue en tiempo real",
    category: "visibility",
    hiddenByDefault: false,
  },
  {
    id: "relationships",
    name: "Relaciones",
    icon: "🤝",
    whatItReveals: "Pipeline, lifecycle de clientes, interacciones, oportunidades abiertas",
    blindWithout: "No tienes contexto de relación con cada cliente o lead",
    category: "visibility",
    hiddenByDefault: false,
  },
  {
    id: "marketing",
    name: "Marketing",
    icon: "📢",
    whatItReveals: "Canales de adquisición, ROI por canal, audiencias, rendimiento de campañas",
    blindWithout: "No sabes de dónde vienen tus clientes ni qué canales funcionan",
    category: "visibility",
    hiddenByDefault: false,
  },
  {
    id: "storage",
    name: "Almacenamiento",
    icon: "📁",
    whatItReveals: "Documentos compartidos, colaboración, assets, archivos críticos",
    blindWithout: "No tienes una fuente de verdad para documentos y assets",
    category: "infrastructure",
    hiddenByDefault: false,
  },
  {
    id: "recordings",
    name: "Grabaciones",
    icon: "🎥",
    whatItReveals: "Decisiones en reuniones, objeciones, feedback real, conocimiento tácito no documentado",
    blindWithout: "Las decisiones se pierden: solo recuerdas lo que alguien anotó, no lo que se dijo",
    category: "depth",
    hiddenByDefault: true,
  },
];

// ── CONNECTORS ──────────────────────────────────────────────
// Each connector reveals one or more dimensions.
// A connector's value = how many unique dimensions it opens.
// Icons use official brand SVGs from Simple Icons (simpleicons.org)

export type Connector = {
  id: string;
  name: string;
  icon: string;
  color: string;
  dimensions: string[];
  category: string;
  description: string;
  uniqueDimensions: string[];
};

const SI = "https://cdn.jsdelivr.net/npm/simple-icons@14/icons";

export const CONNECTORS: Connector[] = [
  { id: "calendar",   name: "Google Calendar",  icon: `${SI}/googlecalendar.svg`, color: "#4285F4", dimensions: ["time", "communication"], category: "Tiempo",         description: "Revela reuniones reales, ciclos comerciales y carga operativa",       uniqueDimensions: ["time"] },
  { id: "notion",     name: "Notion",           icon: `${SI}/notion.svg`,         color: "#000000", dimensions: ["knowledge"],              category: "Conocimiento",   description: "Memoria organizacional: decisiones, specs, documentación",            uniqueDimensions: ["knowledge"] },
  { id: "quickbooks", name: "QuickBooks",       icon: `${SI}/quickbooks.svg`,     color: "#2CA01C", dimensions: ["money"],                  category: "Finanzas",       description: "P&L real, costos por proyecto, impacto financiero",                   uniqueDimensions: ["money"] },
  { id: "mixpanel",   name: "Mixpanel",         icon: `${SI}/mixpanel.svg`,       color: "#7856FF", dimensions: ["usage"],                  category: "Producto",       description: "Cómo se usa realmente tu producto: funnels, retención, features",     uniqueDimensions: ["usage"] },
  { id: "gong",       name: "Gong",             icon: `${SI}/gotomeeting.svg`,    color: "#F68D2E", dimensions: ["conversations", "recordings"], category: "Ventas",    description: "Objeciones reales, grabaciones, lenguaje del cliente",                uniqueDimensions: ["conversations", "recordings"] },
  { id: "okta",       name: "Okta",             icon: `${SI}/okta.svg`,           color: "#007DC1", dimensions: ["identity"],               category: "Identidad",      description: "Quién accede a qué, mapa humano de la organización",                  uniqueDimensions: ["identity"] },
  { id: "datadog",    name: "Datadog",          icon: `${SI}/datadog.svg`,        color: "#632CA6", dimensions: ["operations"],             category: "Observabilidad", description: "Errores, tiempos, interrupciones — cómo funciona tu operación real",  uniqueDimensions: ["operations"] },
  { id: "zendesk",    name: "Zendesk",          icon: `${SI}/zendesk.svg`,        color: "#03363D", dimensions: ["support"],                category: "Soporte",        description: "Problemas recurrentes, clientes en riesgo, calidad del servicio",     uniqueDimensions: [] },
  { id: "gmail",      name: "Gmail",            icon: `${SI}/gmail.svg`,          color: "#EA4335", dimensions: ["communication"],          category: "Comunicación",   description: "Email corporativo — lo tiene todo el mundo",                          uniqueDimensions: [] },
  { id: "slack",      name: "Slack",            icon: `${SI}/slack.svg`,          color: "#4A154B", dimensions: ["communication"],          category: "Comunicación",   description: "Comunicación interna — lo tiene todo el mundo",                       uniqueDimensions: [] },
  { id: "github",     name: "GitHub",           icon: `${SI}/github.svg`,         color: "#181717", dimensions: ["code"],                   category: "Desarrollo",     description: "Repositorios y desarrollo",                                           uniqueDimensions: [] },
  { id: "stripe",     name: "Stripe",           icon: `${SI}/stripe.svg`,         color: "#635BFF", dimensions: ["payments"],               category: "Finanzas",       description: "Pagos y suscripciones",                                               uniqueDimensions: [] },
  { id: "hubspot",    name: "HubSpot",          icon: `${SI}/hubspot.svg`,        color: "#FF7A59", dimensions: ["relationships", "marketing"], category: "Ventas",     description: "CRM y marketing automation",                                          uniqueDimensions: [] },
  { id: "drive",      name: "Google Drive",     icon: `${SI}/googledrive.svg`,    color: "#4285F4", dimensions: ["storage"],                category: "Operaciones",    description: "Almacenamiento y colaboración",                                       uniqueDimensions: [] },
  { id: "analytics",  name: "Google Analytics", icon: `${SI}/googleanalytics.svg`,color: "#E37400", dimensions: ["marketing"],              category: "Datos",          description: "Tráfico web y attribution",                                           uniqueDimensions: [] },
  { id: "salesforce", name: "Salesforce",       icon: `${SI}/salesforce.svg`,     color: "#00A1E0", dimensions: ["relationships"],          category: "Ventas",         description: "CRM enterprise",                                                      uniqueDimensions: [] },
];

// ── DEPENDENCY RULES ────────────────────────────────────────
// "If you have X but not Y, you're blind to Z"

export type Rule = {
  id: string;
  condition: string;
  hasDimensions: string[];
  missingDimensions: string[];
  message: string;
  severity: "critical" | "warning";
  analogy: string; // Makes it intuitive
};

export const RULES: Rule[] = [
  {
    id: "payments-without-usage",
    condition: "Pagos + ¬Uso",
    hasDimensions: ["payments"],
    missingDimensions: ["usage"],
    message: "Sabes quién paga pero no cómo usa tu producto",
    severity: "critical",
    analogy: "Como un restaurant que cuenta las cajas pero no mira si la gente disfruta la comida",
  },
  {
    id: "payments-without-money",
    condition: "Pagos + ¬Finanzas",
    hasDimensions: ["payments"],
    missingDimensions: ["money"],
    message: "Sabes cuánto cobras pero no tu P&L real",
    severity: "critical",
    analogy: "Contas los billetes pero no sabes si el negocio es rentable",
  },
  {
    id: "code-without-ops",
    condition: "Código + ¬Observabilidad",
    hasDimensions: ["code"],
    missingDimensions: ["operations"],
    message: "Desarrollas pero no ves cómo funciona en producción",
    severity: "critical",
    analogy: "Construyes un avión sin instrumentos de vuelo",
  },
  {
    id: "crm-without-conversations",
    condition: "CRM + ¬Conversaciones",
    hasDimensions: ["relationships"],
    missingDimensions: ["conversations"],
    message: "Tienes datos de CRM pero no las conversaciones reales",
    severity: "warning",
    analogy: "Tienes fichas de pacientes pero nunca escuchas sus síntomas",
  },
  {
    id: "communication-without-knowledge",
    condition: "Comunicación + ¬Conocimiento",
    hasDimensions: ["communication"],
    missingDimensions: ["knowledge"],
    message: "La información circula pero no se documenta — la empresa pierde memoria",
    severity: "warning",
    analogy: "Hablar sin tomar notas: cada reunión es un borrador",
  },
  {
    id: "code-without-time",
    condition: "Código + ¬Tiempo",
    hasDimensions: ["code"],
    missingDimensions: ["time"],
    message: "Sabes qué se desarrolla pero no cuánto tiempo real consume",
    severity: "warning",
    analogy: "Mides líneas de código pero no las horas de reuniones que las causan",
  },
  {
    id: "support-without-identity",
    condition: "Soporte + ¬Identidad",
    hasDimensions: ["support"],
    missingDimensions: ["identity"],
    message: "Tienes tickets pero no sabes quién en el equipo es responsable de qué",
    severity: "warning",
    analogy: "Un hospital con doctores pero sin mapa de quién cubre qué turno",
  },
  {
    id: "marketing-without-usage",
    condition: "Marketing + ¬Uso",
    hasDimensions: ["marketing"],
    missingDimensions: ["usage"],
    message: "Atraes gente pero no ves si realmente usan tu producto",
    severity: "critical",
    analogy: "Llenas un restaurante pero no sabes si la gente vuelve",
  },
  {
    id: "payments-without-support",
    condition: "Pagos + ¬Soporte",
    hasDimensions: ["payments"],
    missingDimensions: ["support"],
    message: "Cobras pero no detectas clientes insatisfechos antes de que se vayan",
    severity: "critical",
    analogy: "Un banco cobra pero no escucha las quejas — hasta que el cliente cierra la cuenta",
  },
  {
    id: "knowledge-without-identity",
    condition: "Conocimiento + ¬Identidad",
    hasDimensions: ["knowledge"],
    missingDimensions: ["identity"],
    message: "Documentas pero no sabes quién consume esa documentación",
    severity: "warning",
    analogy: "Una biblioteca sin sistema de préstamos: no sabes qué libros son útiles",
  },
  {
    id: "crm-without-recordings",
    condition: "CRM + ¬Grabaciones",
    hasDimensions: ["relationships"],
    missingDimensions: ["recordings"],
    message: "Tienes fichas de clientes pero no las grabaciones de las reuniones",
    severity: "warning",
    analogy: "Tienes el historial médico pero nunca escuchas al paciente hablar",
  },
  {
    id: "payments-without-recordings",
    condition: "Pagos + ¬Grabaciones",
    hasDimensions: ["payments"],
    missingDimensions: ["recordings"],
    message: "Sabes quién paga pero no qué dicen en las llamadas de renewal",
    severity: "warning",
    analogy: "Cobras sin escuchar: los churns llegan sin aviso",
  },
];

// ── COMPANY PRESETS ─────────────────────────────────────────

export const PRESETS = [
  {
    id: "startup-saas",
    name: "Startup SaaS",
    description: "Typical seed/Series A B2B stack",
    connectors: ["gmail", "slack", "github", "stripe", "hubspot"],
    hiddenDimensions: ["time", "knowledge", "money", "usage", "conversations", "identity", "operations"],
  },
  {
    id: "ecommerce",
    name: "E-Commerce",
    description: "Online store with support",
    connectors: ["gmail", "slack", "stripe", "hubspot", "analytics", "zendesk"],
    hiddenDimensions: ["time", "knowledge", "usage", "conversations", "identity", "operations", "money"],
  },
  {
    id: "mature",
    name: "Empresa madura",
    description: "Established company with most visible dimensions covered",
    connectors: ["gmail", "slack", "github", "stripe", "hubspot", "notion", "zendesk", "datadog", "calendar", "quickbooks", "okta"],
    hiddenDimensions: ["usage", "conversations"],
  },
  {
    id: "dev-tools",
    name: "Dev Tools / OSS",
    description: "Developer product with community",
    connectors: ["github", "slack", "notion", "stripe", "datadog"],
    hiddenDimensions: ["time", "money", "usage", "conversations", "identity", "support", "marketing"],
  },
  {
    id: "solo-founder",
    name: "Solo Founder",
    description: "MVP stage — doing everything alone",
    connectors: ["gmail", "notion", "stripe"],
    hiddenDimensions: ["time", "money", "usage", "conversations", "identity", "operations", "support", "marketing", "code", "relationships"],
  },
];
