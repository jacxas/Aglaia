export const platformReach = [
  { name: 'YouTube', users: 2580, color: '#ff0033' },
  { name: 'Facebook', users: 2350, color: '#1877f2' },
  { name: 'TikTok', users: 1990, color: '#111827' },
  { name: 'Instagram', users: 1910, color: '#e4405f' },
  { name: 'LinkedIn', users: 1330, color: '#0a66c2' },
  { name: 'Messenger', users: 942, color: '#00b2ff' },
  { name: 'Reddit', users: 765, color: '#ff4500' },
  { name: 'Snapchat', users: 738, color: '#facc15' },
  { name: 'X', users: 557, color: '#0f172a' },
  { name: 'Pinterest', users: 351, color: '#e60023' },
];

export const globalGrowth = [
  { year: '2020', users: 3800, adSpend: 132 },
  { year: '2021', users: 4200, adSpend: 154 },
  { year: '2022', users: 4630, adSpend: 184 },
  { year: '2023', users: 4890, adSpend: 207 },
  { year: '2024', users: 5080, adSpend: 247 },
  { year: '2025', users: 5250, adSpend: 277 },
  { year: '2026', users: 5500, adSpend: 304 },
  { year: '2027', users: 5700, adSpend: 336 },
  { year: '2028', users: 6000, adSpend: 370 },
];

export const mexicoPlatforms = [
  { name: 'WhatsApp', value: 92.6, color: '#25d366' },
  { name: 'Facebook', value: 88, color: '#1877f2' },
  { name: 'Instagram', value: 82, color: '#e4405f' },
  { name: 'TikTok', value: 65, color: '#111827' },
  { name: 'X', value: 32, color: '#0f172a' },
  { name: 'LinkedIn', value: 22, color: '#0a66c2' },
  { name: 'Snapchat', value: 18, color: '#facc15' },
  { name: 'Pinterest', value: 12, color: '#e60023' },
];

export const timeSpent = [
  { name: 'TikTok', minutes: 53.8 },
  { name: 'YouTube', minutes: 48.7 },
  { name: 'Instagram', minutes: 34 },
  { name: 'X', minutes: 34 },
  { name: 'Facebook', minutes: 30 },
  { name: 'Snapchat', minutes: 30 },
  { name: 'Reddit', minutes: 24 },
];

export const demographicRadar = [
  { platform: 'TikTok', genZ: 59, millennials: 44, genX: 30, boomers: 16 },
  { platform: 'Instagram', genZ: 78, millennials: 64, genX: 47, boomers: 34 },
  { platform: 'Facebook', genZ: 63, millennials: 80, genX: 76, boomers: 71 },
  { platform: 'LinkedIn', genZ: 22, millennials: 28, genX: 21, boomers: 15 },
  { platform: 'X', genZ: 37, millennials: 35, genX: 26, boomers: 20 },
];

export type DeadPlatform = {
  name: string;
  born: number;
  peak: number;
  died: number | null;
  peakUsers: number;
  cause: string;
  archiveUrl: string;
  vibe: string;
  color: string;
};

export const internetGraveyard: DeadPlatform[] = [
  {
    name: 'MySpace',
    born: 2003,
    peak: 2008,
    died: 2013,
    peakUsers: 115,
    cause: 'Facebook ofrecio una experiencia mas limpia y los usuarios migraron en masa.',
    archiveUrl: 'https://web.archive.org/web/2008/http://www.myspace.com/',
    vibe: 'Custom HTML, top 8 friends y musica en autoplay.',
    color: '#7c3aed',
  },
  {
    name: 'Fotolog',
    born: 2002,
    peak: 2007,
    died: 2016,
    peakUsers: 32,
    cause: 'Instagram absorbio la cultura de fotos cuadradas y diarias.',
    archiveUrl: 'https://web.archive.org/web/2007/http://www.fotolog.com/',
    vibe: 'Una foto al dia con comentarios en cadena.',
    color: '#db2777',
  },
  {
    name: 'Tuenti',
    born: 2006,
    peak: 2012,
    died: 2020,
    peakUsers: 15,
    cause: 'WhatsApp redujo el caso de uso social y la app perdio relevancia.',
    archiveUrl: 'https://web.archive.org/web/2012/http://www.tuenti.com/',
    vibe: 'La red privada universitaria de Espana.',
    color: '#2563eb',
  },
  {
    name: 'Google+',
    born: 2011,
    peak: 2013,
    died: 2019,
    peakUsers: 540,
    cause: 'Falta de adopcion real, bug de privacidad y producto sin foco.',
    archiveUrl: 'https://web.archive.org/web/2013/https://plus.google.com/',
    vibe: 'Circulos sociales que prometian privacidad granular.',
    color: '#dc2626',
  },
  {
    name: 'Vine',
    born: 2012,
    peak: 2015,
    died: 2017,
    peakUsers: 200,
    cause: 'No monetizo a creators y Twitter recorto costos antes de que TikTok llegara.',
    archiveUrl: 'https://web.archive.org/web/2015/https://vine.co/',
    vibe: 'Loops de 6 segundos antes del swipe vertical.',
    color: '#059669',
  },
  {
    name: 'Orkut',
    born: 2004,
    peak: 2010,
    died: 2014,
    peakUsers: 300,
    cause: 'Pese a su fuerza en Brasil e India, perdio contra Facebook.',
    archiveUrl: 'https://web.archive.org/web/2010/http://www.orkut.com/',
    vibe: 'Scraps, comunidades y testimonios publicos.',
    color: '#f97316',
  },
  {
    name: 'Clubhouse',
    born: 2020,
    peak: 2021,
    died: null,
    peakUsers: 10,
    cause: 'No murio del todo, pero Spaces, Discord y formatos asincronos lo dejaron sin nicho.',
    archiveUrl: 'https://web.archive.org/web/2021/https://www.clubhouse.com/',
    vibe: 'Audio social post-pandemia con salas VIP.',
    color: '#d97706',
  },
  {
    name: 'Friendster',
    born: 2002,
    peak: 2008,
    died: 2015,
    peakUsers: 115,
    cause: 'Problemas tecnicos cronicos y migracion a MySpace y Facebook.',
    archiveUrl: 'https://web.archive.org/web/2008/http://www.friendster.com/',
    vibe: 'Padre fundador de la web social moderna.',
    color: '#0ea5e9',
  },
];

export type TimeMachineSlide = {
  year: string;
  title: string;
  bullets: string[];
  ui: string;
  uiAccent: string;
  tone: 'light' | 'dark';
};

export type TimeMachineSeries = {
  id: string;
  platform: string;
  currentUrl: string;
  color: string;
  slides: TimeMachineSlide[];
};

export const timeMachineSeries: TimeMachineSeries[] = [
  {
    id: 'facebook',
    platform: 'Facebook',
    currentUrl: 'https://www.facebook.com/',
    color: 'from-blue-600 to-indigo-600',
    slides: [
      { year: '2008', title: 'Muro y perfil universitario', bullets: ['Pokes en portada', 'Muro cronologico', 'Aplicaciones de terceros'], ui: 'wall', uiAccent: '#1877f2', tone: 'light' },
      { year: '2012', title: 'Timeline y movil', bullets: ['Lanzamiento de Timeline', 'Foco en mobile web', 'Likes como senal social'], ui: 'timeline', uiAccent: '#1d4ed8', tone: 'light' },
      { year: '2016', title: 'Algoritmo de noticias', bullets: ['Feed algoritmico', 'Reactions emocionales', 'Live video'], ui: 'feed', uiAccent: '#2563eb', tone: 'light' },
      { year: '2020', title: 'Grupos y commerce', bullets: ['Marketplace expandido', 'Stories y Reels', 'Comunidades nicho'], ui: 'commerce', uiAccent: '#1e3a8a', tone: 'dark' },
      { year: '2026', title: 'Meta social fabric', bullets: ['IA generativa en feed', 'Comercio social y video', 'Identidad multi-plataforma'], ui: 'ai', uiAccent: '#312e81', tone: 'dark' },
    ],
  },
  {
    id: 'youtube',
    platform: 'YouTube',
    currentUrl: 'https://www.youtube.com/',
    color: 'from-red-600 to-rose-600',
    slides: [
      { year: '2006', title: 'Broadcast Yourself', bullets: ['Viralidad organica', 'Canales basicos', 'Sin monetizacion'], ui: 'wall', uiAccent: '#dc2626', tone: 'light' },
      { year: '2012', title: 'Partner Program', bullets: ['Suscripciones', 'Creators como negocio', 'Anuncios pre-roll'], ui: 'timeline', uiAccent: '#b91c1c', tone: 'light' },
      { year: '2016', title: 'Material design', bullets: ['UI rediseno radical', 'Live streaming', 'Audiencia movil dominante'], ui: 'feed', uiAccent: '#991b1b', tone: 'light' },
      { year: '2020', title: 'Shorts y suscripciones', bullets: ['Formato corto vs TikTok', 'YouTube Premium', 'Recommendations IA'], ui: 'commerce', uiAccent: '#7f1d1d', tone: 'dark' },
      { year: '2026', title: 'TV global con IA', bullets: ['Doblaje IA automatico', 'Shopping nativo', 'Search semantico'], ui: 'ai', uiAccent: '#450a0a', tone: 'dark' },
    ],
  },
  {
    id: 'instagram',
    platform: 'Instagram',
    currentUrl: 'https://www.instagram.com/',
    color: 'from-pink-600 to-orange-500',
    slides: [
      { year: '2010', title: 'Fotos cuadradas y filtros', bullets: ['Filtros como diferenciador', 'Solo movil', 'Feed cronologico'], ui: 'wall', uiAccent: '#e4405f', tone: 'light' },
      { year: '2014', title: 'Marca y publishers', bullets: ['Adopcion masiva de marcas', 'Hashtags como descubrimiento', 'Crecimiento de influencers'], ui: 'timeline', uiAccent: '#be185d', tone: 'light' },
      { year: '2017', title: 'Stories everywhere', bullets: ['Copia y mejora de Snapchat', 'Direct messages clave', 'Algoritmo en feed'], ui: 'feed', uiAccent: '#9d174d', tone: 'light' },
      { year: '2021', title: 'Reels y shopping', bullets: ['Video corto prioritario', 'Tienda integrada', 'Creators como economia'], ui: 'commerce', uiAccent: '#831843', tone: 'dark' },
      { year: '2026', title: 'Discovery con IA', bullets: ['Generacion asistida', 'Live shopping', 'Edicion automatica de video'], ui: 'ai', uiAccent: '#500724', tone: 'dark' },
    ],
  },
  {
    id: 'twitter',
    platform: 'Twitter / X',
    currentUrl: 'https://x.com/',
    color: 'from-slate-900 to-slate-700',
    slides: [
      { year: '2009', title: 'Microblogging abierto', bullets: ['140 caracteres', 'Sin algoritmo', 'Retweet manual'], ui: 'wall', uiAccent: '#0ea5e9', tone: 'light' },
      { year: '2013', title: 'Trending topics globales', bullets: ['Hashtags virales', 'Conversacion en vivo', 'IPO y crecimiento'], ui: 'timeline', uiAccent: '#0284c7', tone: 'light' },
      { year: '2016', title: 'Algoritmo y politica', bullets: ['Timeline algoritmico', 'Moderacion crecio', 'Influencia electoral'], ui: 'feed', uiAccent: '#075985', tone: 'light' },
      { year: '2022', title: 'Cambio a X', bullets: ['Compra de Musk', 'Suscripciones premium', 'Rediseno radical'], ui: 'commerce', uiAccent: '#0f172a', tone: 'dark' },
      { year: '2026', title: 'Super-app social', bullets: ['Pagos integrados', 'Video largo', 'IA conversacional Grok'], ui: 'ai', uiAccent: '#020617', tone: 'dark' },
    ],
  },
];

export const pricingTiers = [
  {
    name: 'Free',
    price: '$0',
    period: '/mes',
    audience: 'Curiosos, estudiantes y exploradores',
    cta: 'Empezar gratis',
    features: ['20 busquedas CDX por dia', 'Snapshots basicos por dominio', 'Analytics globales en vivo', 'Acceso al Internet Graveyard'],
    highlight: false,
  },
  {
    name: 'Pro',
    price: '$19',
    period: '/mes',
    audience: 'Creators, marketers y analistas independientes',
    cta: 'Probar Pro',
    features: ['Analisis IA de evolucion (Archive AI)', 'Comparaciones ilimitadas', 'Timelines interactivos', 'Exportacion PDF, JSON y CSV', 'Modo investigador'],
    highlight: true,
  },
  {
    name: 'Agency',
    price: '$99',
    period: '/mes',
    audience: 'Agencias y equipos de marca',
    cta: 'Reservar demo',
    features: ['Informes automaticos por marca', 'Auditoria historica de competencia', 'White label y dominio propio', 'Alertas de cambios de UI', 'Workspaces y permisos por rol'],
    highlight: false,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    audience: 'Universidades, medios e investigadores',
    cta: 'Hablar con ventas',
    features: ['Investigacion historica masiva', 'API privada y datasets archivisticos', 'SLA y soporte dedicado', 'Onboarding y data ingestion', 'Acceso a corpus Wayback ampliado'],
    highlight: false,
  },
];

export const sourceLinks = [
  { label: 'Wayback CDX API', href: 'https://web.archive.org/cdx/search/cdx?url=archive.org&output=json&limit=3' },
  { label: 'Wayback original', href: 'https://web.archive.org/web/20260000000000*/redes%20sociales' },
  { label: 'DataReportal / Kepios', href: 'https://datareportal.com' },
  { label: 'Internet Archive', href: 'https://archive.org' },
];

export const featureMap: Record<string, { added: string[]; removed: string[]; uiComplexity: number; businessImpact: number }> = {
  facebook: {
    added: ['Feed algoritmico', 'Stories', 'Marketplace', 'Reels', 'IA generativa en composer'],
    removed: ['Pokes prominentes', 'Gifts virtuales', 'Mini apps de terceros', 'Muro cronologico publico'],
    uiComplexity: 412,
    businessImpact: 580,
  },
  youtube: {
    added: ['Shorts', 'YouTube Premium', 'Live streaming', 'Doblaje IA', 'Shopping nativo'],
    removed: ['Estrellas de rating', 'Comentarios anidados originales', 'Pagina de inicio con feeds editoriales', 'Sin recomendaciones IA'],
    uiComplexity: 365,
    businessImpact: 720,
  },
  instagram: {
    added: ['Stories', 'Reels', 'Shopping', 'Mensajes directos', 'Discovery con IA'],
    removed: ['Filtros con marca propia limitados', 'Feed cronologico estricto', 'Solo formato cuadrado', 'UI minima estilo Polaroid'],
    uiComplexity: 388,
    businessImpact: 640,
  },
  twitter: {
    added: ['Suscripciones premium', 'Video largo', 'Pagos integrados', 'IA Grok', 'Comunidades'],
    removed: ['Limite estricto de 140 caracteres', 'Estrellas de favoritos', 'Timeline cronologico por defecto', 'Branding del pajarito azul'],
    uiComplexity: 295,
    businessImpact: 410,
  },
};
