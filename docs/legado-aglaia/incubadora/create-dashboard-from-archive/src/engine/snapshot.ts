// Snapshot Capture Engine
// Pipeline real: CDX API -> Snapshot URL -> HTML -> DOM -> JSON Structure
// Todo se ejecuta en el navegador usando fetch + DOMParser sobre HTML archivado real.

export type CdxSnapshot = {
  timestamp: string;
  original: string;
  statuscode: string;
  mimetype: string;
  digest: string;
};

export type ExtractedStructure = {
  url: string;
  timestamp: string;
  waybackRawUrl: string;
  waybackViewUrl: string;
  // SEO
  title: string;
  metaDescription: string;
  h1: string[];
  h2Count: number;
  // Estructura
  navItems: string[];
  ctas: string[];
  forms: number;
  inputs: number;
  links: number;
  images: number;
  scripts: number;
  // Branding / visual
  colors: string[];
  logoCandidates: string[];
  // Tech signals
  tech: string[];
  // Metricas derivadas
  domNodes: number;
  htmlBytes: number;
  textLength: number;
};

const COLOR_REGEX = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b|rgba?\([^)]*\)/g;

const TECH_SIGNATURES: Array<{ name: string; test: (html: string) => boolean }> = [
  { name: 'jQuery', test: (h) => /jquery(\.min)?\.js/i.test(h) },
  { name: 'React', test: (h) => /react(\.production|\.development|-dom)?/i.test(h) || /data-reactroot/i.test(h) },
  { name: 'Angular', test: (h) => /ng-app|angular(\.min)?\.js/i.test(h) },
  { name: 'Vue', test: (h) => /vue(\.min|\.runtime)?\.js/i.test(h) || /data-v-[0-9a-f]{8}/i.test(h) },
  { name: 'Bootstrap', test: (h) => /bootstrap(\.min)?\.(css|js)/i.test(h) },
  { name: 'Google Analytics', test: (h) => /google-analytics\.com|gtag\(|ga\.js|analytics\.js/i.test(h) },
  { name: 'Google Tag Manager', test: (h) => /googletagmanager\.com/i.test(h) },
  { name: 'Tailwind', test: (h) => /tailwind/i.test(h) },
  { name: 'Flash', test: (h) => /\.swf|application\/x-shockwave-flash/i.test(h) },
  { name: 'WordPress', test: (h) => /wp-content|wp-includes/i.test(h) },
  { name: 'Webpack', test: (h) => /webpack|__webpack_require__/i.test(h) },
  { name: 'Open Graph', test: (h) => /property=["']og:/i.test(h) },
  { name: 'Service Worker', test: (h) => /serviceworker|navigator\.serviceWorker/i.test(h) },
  { name: 'CDN', test: (h) => /cloudfront\.net|akamai|cdn\./i.test(h) },
];

const CTA_KEYWORDS = [
  'sign up', 'signup', 'log in', 'login', 'register', 'join', 'subscribe', 'buy now', 'shop',
  'get started', 'try', 'download', 'add to cart', 'checkout', 'learn more', 'create account',
  'registrate', 'iniciar sesion', 'comprar', 'suscribir', 'unete', 'empezar',
];

export function buildCdxUrl(url: string, from?: string, to?: string, limit = 40, collapse = 'timestamp:8') {
  const params = new URLSearchParams({
    url: url.trim(),
    output: 'json',
    fl: 'timestamp,original,statuscode,mimetype,digest',
    filter: 'statuscode:200',
    collapse,
    limit: String(limit),
  });
  if (from && from.trim()) params.set('from', from.trim());
  if (to && to.trim()) params.set('to', to.trim());
  return `https://web.archive.org/cdx/search/cdx?${params.toString()}`;
}

export async function fetchCdx(url: string, from?: string, to?: string, limit = 40, collapse = 'timestamp:8'): Promise<CdxSnapshot[]> {
  const response = await fetch(buildCdxUrl(url, from, to, limit, collapse));
  if (!response.ok) throw new Error('CDX API no respondio correctamente.');
  const data = (await response.json()) as string[][];
  return (Array.isArray(data) ? data.slice(1) : [])
    .filter((row) => row[0] && row[1])
    .map(([timestamp, original, statuscode, mimetype, digest]) => ({ timestamp, original, statuscode, mimetype, digest }));
}

// Wayback raw HTML: el sufijo id_ entrega el documento original sin la barra de Wayback.
export function rawSnapshotUrl(snapshot: CdxSnapshot) {
  return `https://web.archive.org/web/${snapshot.timestamp}id_/${snapshot.original}`;
}

export function viewSnapshotUrl(snapshot: CdxSnapshot) {
  return `https://web.archive.org/web/${snapshot.timestamp}/${snapshot.original}`;
}

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

function normalizeText(value: string | null | undefined) {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

export function extractStructure(html: string, snapshot: CdxSnapshot): ExtractedStructure {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const title = normalizeText(doc.querySelector('title')?.textContent) || '(sin title)';
  const metaDescription = normalizeText(doc.querySelector('meta[name="description"]')?.getAttribute('content')) || '(sin meta description)';

  const h1 = Array.from(doc.querySelectorAll('h1'))
    .map((node) => normalizeText(node.textContent))
    .filter(Boolean)
    .slice(0, 6);
  const h2Count = doc.querySelectorAll('h2').length;

  const navItems = unique(
    Array.from(doc.querySelectorAll('nav a, header a, [role="navigation"] a'))
      .map((node) => normalizeText(node.textContent))
      .filter((text) => text.length > 1 && text.length < 32),
  ).slice(0, 14);

  const ctas = unique(
    Array.from(doc.querySelectorAll('a, button, input[type="submit"]'))
      .map((node) => normalizeText(node.textContent) || normalizeText(node.getAttribute('value')))
      .filter((text) => {
        const lower = text.toLowerCase();
        return text.length > 1 && text.length < 40 && CTA_KEYWORDS.some((kw) => lower.includes(kw));
      }),
  ).slice(0, 12);

  const colorsRaw = (html.match(COLOR_REGEX) || []).map((c) => c.toLowerCase());
  const colorCounts = colorsRaw.reduce<Record<string, number>>((acc, color) => {
    if (color === '#fff' || color === '#ffffff' || color === '#000' || color === '#000000') {
      acc[color] = (acc[color] || 0) + 0.4; // restamos peso a colores neutros muy comunes
    } else {
      acc[color] = (acc[color] || 0) + 1;
    }
    return acc;
  }, {});
  const colors = Object.entries(colorCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([color]) => color)
    .filter((c) => c.startsWith('#'))
    .slice(0, 8);

  const logoCandidates = unique(
    Array.from(doc.querySelectorAll('img'))
      .filter((img) => {
        const hint = `${img.getAttribute('alt') || ''} ${img.getAttribute('src') || ''} ${img.getAttribute('class') || ''} ${img.id}`.toLowerCase();
        return hint.includes('logo') || hint.includes('brand');
      })
      .map((img) => normalizeText(img.getAttribute('alt')) || normalizeText(img.getAttribute('src')))
      .filter(Boolean),
  ).slice(0, 4);

  const tech = TECH_SIGNATURES.filter((sig) => sig.test(html)).map((sig) => sig.name);

  const textLength = normalizeText(doc.body?.textContent).length;

  return {
    url: snapshot.original,
    timestamp: snapshot.timestamp,
    waybackRawUrl: rawSnapshotUrl(snapshot),
    waybackViewUrl: viewSnapshotUrl(snapshot),
    title,
    metaDescription,
    h1,
    h2Count,
    navItems,
    ctas,
    forms: doc.querySelectorAll('form').length,
    inputs: doc.querySelectorAll('input, textarea, select').length,
    links: doc.querySelectorAll('a').length,
    images: doc.querySelectorAll('img').length,
    scripts: doc.querySelectorAll('script').length,
    colors,
    logoCandidates,
    tech,
    domNodes: doc.querySelectorAll('*').length,
    htmlBytes: new Blob([html]).size,
    textLength,
  };
}

// CORS: web.archive.org permite fetch directo de id_ en la mayoria de casos.
// Si falla, intentamos con un proxy de solo lectura (allorigins) como respaldo.
export async function fetchSnapshotHtml(snapshot: CdxSnapshot): Promise<string> {
  const raw = rawSnapshotUrl(snapshot);
  try {
    const response = await fetch(raw);
    if (response.ok) {
      const text = await response.text();
      if (text && text.length > 0) return text;
    }
  } catch {
    // continua a respaldo
  }

  const proxied = `https://api.allorigins.win/raw?url=${encodeURIComponent(raw)}`;
  const response = await fetch(proxied);
  if (!response.ok) throw new Error('No fue posible recuperar el HTML del snapshot (CORS).');
  return response.text();
}

export async function captureStructure(snapshot: CdxSnapshot): Promise<ExtractedStructure> {
  const html = await fetchSnapshotHtml(snapshot);
  return extractStructure(html, snapshot);
}

// Visual / structural diff real entre dos estructuras extraidas.
export type StructureDiff = {
  navAdded: string[];
  navRemoved: string[];
  ctasAdded: string[];
  ctasRemoved: string[];
  colorsAdded: string[];
  colorsRemoved: string[];
  techAdded: string[];
  techRemoved: string[];
  titleChanged: boolean;
  metaChanged: boolean;
  h1Changed: boolean;
  deltas: {
    domNodes: number;
    scripts: number;
    images: number;
    forms: number;
    links: number;
    htmlBytes: number;
    textLength: number;
    domComplexityPct: number;
  };
};

function diffLists(a: string[], b: string[]) {
  const setA = new Set(a.map((x) => x.toLowerCase()));
  const setB = new Set(b.map((x) => x.toLowerCase()));
  const added = b.filter((x) => !setA.has(x.toLowerCase()));
  const removed = a.filter((x) => !setB.has(x.toLowerCase()));
  return { added, removed };
}

export function diffStructures(a: ExtractedStructure, b: ExtractedStructure): StructureDiff {
  const nav = diffLists(a.navItems, b.navItems);
  const ctas = diffLists(a.ctas, b.ctas);
  const colors = diffLists(a.colors, b.colors);
  const tech = diffLists(a.tech, b.tech);

  const domComplexityPct = a.domNodes === 0 ? 100 : Math.round(((b.domNodes - a.domNodes) / a.domNodes) * 100);

  return {
    navAdded: nav.added,
    navRemoved: nav.removed,
    ctasAdded: ctas.added,
    ctasRemoved: ctas.removed,
    colorsAdded: colors.added,
    colorsRemoved: colors.removed,
    techAdded: tech.added,
    techRemoved: tech.removed,
    titleChanged: a.title !== b.title,
    metaChanged: a.metaDescription !== b.metaDescription,
    h1Changed: JSON.stringify(a.h1) !== JSON.stringify(b.h1),
    deltas: {
      domNodes: b.domNodes - a.domNodes,
      scripts: b.scripts - a.scripts,
      images: b.images - a.images,
      forms: b.forms - a.forms,
      links: b.links - a.links,
      htmlBytes: b.htmlBytes - a.htmlBytes,
      textLength: b.textLength - a.textLength,
      domComplexityPct,
    },
  };
}

// Brand Evolution: deriva un reporte narrativo de la diff real.
export function buildEvolutionReport(a: ExtractedStructure, b: ExtractedStructure, diff: StructureDiff): string[] {
  const lines: string[] = [];
  const yearA = a.timestamp.slice(0, 4);
  const yearB = b.timestamp.slice(0, 4);

  lines.push(`Entre ${yearA} y ${yearB}, la complejidad del DOM ${diff.deltas.domComplexityPct >= 0 ? 'crecio' : 'se redujo'} un ${Math.abs(diff.deltas.domComplexityPct)}% (de ${a.domNodes} a ${b.domNodes} nodos).`);

  if (diff.deltas.scripts !== 0) {
    lines.push(`El numero de scripts paso de ${a.scripts} a ${b.scripts} (${diff.deltas.scripts >= 0 ? '+' : ''}${diff.deltas.scripts}), una senal de mayor interactividad y tracking.`);
  }
  if (diff.techAdded.length) {
    lines.push(`Tecnologias adoptadas: ${diff.techAdded.join(', ')}.`);
  }
  if (diff.techRemoved.length) {
    lines.push(`Tecnologias abandonadas: ${diff.techRemoved.join(', ')}.`);
  }
  if (diff.titleChanged) {
    lines.push(`El title cambio de "${a.title}" a "${b.title}", reflejando un reposicionamiento de marca o SEO.`);
  }
  if (diff.ctasAdded.length) {
    lines.push(`Nuevos llamados a la accion: ${diff.ctasAdded.join(', ')}.`);
  }
  if (diff.navAdded.length || diff.navRemoved.length) {
    lines.push(`La navegacion cambio: ${diff.navAdded.length} elementos agregados y ${diff.navRemoved.length} removidos, indicando una reorganizacion de la arquitectura de informacion.`);
  }
  if (diff.colorsAdded.length) {
    lines.push(`Paleta actualizada con nuevos colores dominantes (${diff.colorsAdded.slice(0, 4).join(', ')}).`);
  }

  lines.push(`El peso del HTML paso de ${(a.htmlBytes / 1024).toFixed(1)} KB a ${(b.htmlBytes / 1024).toFixed(1)} KB.`);
  return lines;
}
