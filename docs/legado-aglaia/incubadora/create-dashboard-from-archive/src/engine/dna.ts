import type { ExtractedStructure, StructureDiff } from './snapshot';

// Brand DNA Engine
// Deriva un perfil coherente de marca, estrategia y madurez a partir de snapshots reales.

export type BrandDNA = {
  // Identidad
  colorRetentionYears: number;
  primaryColors: string[];
  colorStability: 'stable' | 'evolving' | 'disrupted';

  // Arquitectura
  navigationPattern: 'vertical' | 'horizontal' | 'hybrid' | 'feed-first' | 'app-like';
  navigationTransition: string;

  // Modelo de contenido
  contentModel: string;
  contentModelTransition: string;

  // Complejidad
  complexityScore: number; // 0-100
  complexityDeltaPct: number;

  // Monetizacion
  monetizationSurfaces: number;
  monetizationStrategy: 'none' | 'ads' | 'commerce' | 'subscription' | 'hybrid';
  monetizationTransition: string;

  // Conversion
  conversionStrategy: string;
  conversionStrategyTransition: string;

  // Stack
  stackMaturity: 'early' | 'growing' | 'modern' | 'ai-era';

  // KPI propio
  evolutionScore: number; // 0-100
  evolutionScoreBreakdown: Record<string, number>;

  // Narrativa ejecutiva
  narrative: string[];
};

function inferNavPattern(structure: ExtractedStructure): BrandDNA['navigationPattern'] {
  const nav = structure.navItems.join(' ').toLowerCase();
  if (nav.includes('feed') || nav.includes('home') && structure.scripts > 40) return 'feed-first';
  if (structure.domNodes > 1200 && structure.ctas.length > 8) return 'app-like';
  if (structure.navItems.length <= 6) return 'horizontal';
  if (structure.navItems.length > 12) return 'vertical';
  return 'hybrid';
}

function inferContentModel(structure: ExtractedStructure): string {
  const ctaText = structure.ctas.join(' ').toLowerCase();
  if (ctaText.includes('watch') || ctaText.includes('video') || structure.images > 40) return 'video-first';
  if (ctaText.includes('shop') || ctaText.includes('buy') || ctaText.includes('cart')) return 'commerce-first';
  if (structure.forms > 3 || structure.inputs > 8) return 'profile / form';
  if (structure.images > 20 && structure.ctas.length > 5) return 'feed / discovery';
  return 'editorial / profile';
}

function inferMonetization(structure: ExtractedStructure): BrandDNA['monetizationStrategy'] {
  const ctaText = structure.ctas.join(' ').toLowerCase();
  const tech = structure.tech.map((t) => t.toLowerCase());
  if (ctaText.includes('subscribe') || ctaText.includes('start free trial') || ctaText.includes('plan')) return 'subscription';
  if (ctaText.includes('buy') || ctaText.includes('cart') || ctaText.includes('shop')) return 'commerce';
  if (tech.includes('google analytics') || tech.includes('google tag manager')) return 'ads';
  if (structure.ctas.length === 0 && structure.forms === 0) return 'none';
  return 'hybrid';
}

function inferConversionStrategy(structure: ExtractedStructure): string {
  const ctaText = structure.ctas.join(' ').toLowerCase();
  if (ctaText.includes('buy now') || ctaText.includes('add to cart')) return 'direct purchase';
  if (ctaText.includes('subscribe') || ctaText.includes('free trial')) return 'subscription funnel';
  if (ctaText.includes('sign up') || ctaText.includes('get started')) return 'lead generation';
  if (ctaText.includes('download') || ctaText.includes('install')) return 'acquisition / install';
  return 'awareness / browse';
}

function countMonetizationSurfaces(structure: ExtractedStructure): number {
  let count = 0;
  const ctaText = structure.ctas.join(' ').toLowerCase();
  if (ctaText.includes('buy') || ctaText.includes('shop')) count += 1;
  if (ctaText.includes('subscribe') || ctaText.includes('plan')) count += 1;
  if (ctaText.includes('download') || ctaText.includes('install')) count += 1;
  if (structure.tech.includes('Google Analytics') || structure.tech.includes('Google Tag Manager')) count += 1;
  if (structure.forms > 0) count += 1;
  if (structure.ctas.length > 6) count += 1;
  if (structure.images > 30) count += 1;
  if (structure.tech.includes('Open Graph')) count += 1;
  if (structure.inputs > 10) count += 1;
  if (structure.scripts > 25) count += 1;
  if (structure.navItems.length > 12) count += 1;
  if (structure.h2Count > 20) count += 1;
  return count;
}

function inferStackMaturity(structure: ExtractedStructure): BrandDNA['stackMaturity'] {
  const tech = structure.tech.map((t) => t.toLowerCase());
  if (tech.includes('flash')) return 'early';
  if (structure.scripts < 8) return 'early';
  if (structure.tech.includes('service worker') || structure.tech.includes('tailwind') || structure.scripts > 60) return 'ai-era';
  if (structure.tech.includes('react') || structure.tech.includes('vue') || structure.tech.includes('webpack')) return 'modern';
  return 'growing';
}

function computeComplexityScore(structure: ExtractedStructure): number {
  const nodesScore = Math.min(25, structure.domNodes / 200);
  const scriptScore = Math.min(20, structure.scripts / 3);
  const formScore = Math.min(15, structure.forms * 3 + structure.inputs / 4);
  const navScore = Math.min(15, structure.navItems.length);
  const ctaScore = Math.min(15, structure.ctas.length * 1.5);
  const imageScore = Math.min(10, structure.images / 10);
  return Math.round(Math.min(100, nodesScore + scriptScore + formScore + navScore + ctaScore + imageScore));
}

function computeEvolutionScore(_a: ExtractedStructure, _b: ExtractedStructure, diff: StructureDiff): number {
  const structureDelta = Math.min(25, Math.abs(diff.deltas.domComplexityPct) / 4);
  const techShift = Math.min(25, (diff.techAdded.length + diff.techRemoved.length) * 6);
  const seoShift = [diff.titleChanged, diff.metaChanged, diff.h1Changed].filter(Boolean).length * 8;
  const navShift = Math.min(20, (diff.navAdded.length + diff.navRemoved.length) * 2);
  const ctaShift = Math.min(20, (diff.ctasAdded.length + diff.ctasRemoved.length) * 2);
  const byteShift = Math.min(15, Math.abs(diff.deltas.htmlBytes) / 20000);
  return Math.round(Math.min(100, structureDelta + techShift + seoShift + navShift + ctaShift + byteShift));
}

function colorRetention(a: ExtractedStructure, b: ExtractedStructure): { stable: boolean; overlap: string[] } {
  const setA = new Set(a.colors.map((c) => c.toLowerCase()));
  const overlap = b.colors.filter((c) => setA.has(c.toLowerCase()));
  return { stable: overlap.length >= 1, overlap };
}

function describeTransition(from: string, to: string): string {
  if (from === to) return `Se mantuvo como ${to}`;
  return `De ${from} a ${to}`;
}

export function buildBrandDNA(a: ExtractedStructure, b: ExtractedStructure, diff: StructureDiff, years: number): BrandDNA {
  const patternA = inferNavPattern(a);
  const patternB = inferNavPattern(b);
  const contentA = inferContentModel(a);
  const contentB = inferContentModel(b);
  const monetizationA = inferMonetization(a);
  const monetizationB = inferMonetization(b);
  const conversionA = inferConversionStrategy(a);
  const conversionB = inferConversionStrategy(b);
  const surfacesA = countMonetizationSurfaces(a);
  const surfacesB = countMonetizationSurfaces(b);
  const complexityA = computeComplexityScore(a);
  const complexityB = computeComplexityScore(b);
  const maturityA = inferStackMaturity(a);
  const maturityB = inferStackMaturity(b);
  const evolutionScore = computeEvolutionScore(a, b, diff);
  const retention = colorRetention(a, b);

  const colorStability: BrandDNA['colorStability'] = retention.stable ? (years > 15 ? 'stable' : 'evolving') : 'disrupted';

  const narrative: string[] = [];
  narrative.push(`La marca ${retention.stable ? 'conservo' : 'cambio'} colores clave a lo largo de ${years} anos${retention.overlap.length ? ` (${retention.overlap.slice(0, 3).join(', ')})` : ''}.`);
  narrative.push(`La arquitectura de navegacion paso de un patron ${patternA} a uno ${patternB}.`);
  narrative.push(`El modelo de contenido evoluciono de "${contentA}" a "${contentB}".`);
  narrative.push(`La complejidad de interfaz se incremento un ${Math.max(0, ((complexityB - complexityA) / Math.max(1, complexityA)) * 100).toFixed(0)}% y la superficie de monetizacion paso de ${surfacesA} a ${surfacesB}.`);
  narrative.push(`La estrategia de conversion cambio de "${conversionA}" a "${conversionB}".`);
  narrative.push(`El stack maduro de ${maturityA} a ${maturityB}, con ${diff.techAdded.length} tecnologias adoptadas y ${diff.techRemoved.length} abandonadas.`);

  return {
    colorRetentionYears: retention.stable ? years : 0,
    primaryColors: b.colors.slice(0, 3),
    colorStability,
    navigationPattern: patternB,
    navigationTransition: describeTransition(patternA, patternB),
    contentModel: contentB,
    contentModelTransition: describeTransition(contentA, contentB),
    complexityScore: complexityB,
    complexityDeltaPct: Math.round(((complexityB - complexityA) / Math.max(1, complexityA)) * 100),
    monetizationSurfaces: surfacesB,
    monetizationStrategy: monetizationB,
    monetizationTransition: describeTransition(monetizationA, monetizationB),
    conversionStrategy: conversionB,
    conversionStrategyTransition: describeTransition(conversionA, conversionB),
    stackMaturity: maturityB,
    evolutionScore,
    evolutionScoreBreakdown: {
      estructura: Math.round(Math.min(25, Math.abs(diff.deltas.domComplexityPct) / 4)),
      tecnologia: Math.min(25, (diff.techAdded.length + diff.techRemoved.length) * 6),
      seo: [diff.titleChanged, diff.metaChanged, diff.h1Changed].filter(Boolean).length * 8,
      navegacion: Math.min(20, (diff.navAdded.length + diff.navRemoved.length) * 2),
      conversion: Math.min(20, (diff.ctasAdded.length + diff.ctasRemoved.length) * 2),
    },
    narrative,
  };
}

export function evolutionScoreLabel(score: number) {
  if (score >= 90) return 'Transformador';
  if (score >= 75) return 'Innovador';
  if (score >= 55) return 'Evolucion activa';
  if (score >= 35) return 'Iterador';
  return 'Estatico';
}
