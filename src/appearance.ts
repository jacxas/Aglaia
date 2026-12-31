export type OrbShape = 'sphere' | 'prism' | 'ring' | 'monolith' | 'bloom';
export type OrbMaterial = 'gold_liquid' | 'graphite' | 'bronze' | 'opal' | 'ivory';
export type AccentPalette = 'gold' | 'slate' | 'emerald' | 'sapphire' | 'pearl';
export type VoiceTypography = 'editorial' | 'classical' | 'modern';

export interface AglaiaAppearance {
  orbShape: OrbShape;
  orbMaterial: OrbMaterial;
  accentPalette: AccentPalette;
  voiceTypography: VoiceTypography;
  rationale: string;
  updatedAt: string | null;
  updatedBy: 'default' | 'aglaia' | 'user';
}

export const ORB_SHAPES: readonly OrbShape[] = ['sphere', 'prism', 'ring', 'monolith', 'bloom'];
export const ORB_MATERIALS: readonly OrbMaterial[] = [
  'gold_liquid',
  'graphite',
  'bronze',
  'opal',
  'ivory',
];
export const ACCENT_PALETTES: readonly AccentPalette[] = [
  'gold',
  'slate',
  'emerald',
  'sapphire',
  'pearl',
];
export const VOICE_TYPOGRAPHIES: readonly VoiceTypography[] = [
  'editorial',
  'classical',
  'modern',
];

export const DEFAULT_APPEARANCE: AglaiaAppearance = {
  orbShape: 'sphere',
  orbMaterial: 'gold_liquid',
  accentPalette: 'gold',
  voiceTypography: 'editorial',
  rationale: '',
  updatedAt: null,
  updatedBy: 'default',
};

export const SHAPE_LABELS: Record<OrbShape, string> = {
  sphere: 'Esfera',
  prism: 'Prisma',
  ring: 'Aro',
  monolith: 'Monolito',
  bloom: 'Rosetón',
};

export const MATERIAL_LABELS: Record<OrbMaterial, string> = {
  gold_liquid: 'Oro líquido',
  graphite: 'Grafito',
  bronze: 'Bronce',
  opal: 'Ópalo',
  ivory: 'Marfil',
};

export const PALETTE_LABELS: Record<AccentPalette, string> = {
  gold: 'Oro',
  slate: 'Acero',
  emerald: 'Esmeralda',
  sapphire: 'Zafiro',
  pearl: 'Perla',
};

export const TYPOGRAPHY_LABELS: Record<VoiceTypography, string> = {
  editorial: 'Editorial',
  classical: 'Clásica',
  modern: 'Moderna',
};

export function sanitizeAppearance(
  raw: unknown,
  fallback: AglaiaAppearance = DEFAULT_APPEARANCE,
  updatedBy: 'default' | 'aglaia' | 'user' = 'aglaia'
): AglaiaAppearance {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const orbShape = ORB_SHAPES.includes(input.orbShape as OrbShape)
    ? (input.orbShape as OrbShape)
    : fallback.orbShape;

  const orbMaterial = ORB_MATERIALS.includes(input.orbMaterial as OrbMaterial)
    ? (input.orbMaterial as OrbMaterial)
    : fallback.orbMaterial;

  const accentPalette = ACCENT_PALETTES.includes(input.accentPalette as AccentPalette)
    ? (input.accentPalette as AccentPalette)
    : fallback.accentPalette;

  const voiceTypography = VOICE_TYPOGRAPHIES.includes(input.voiceTypography as VoiceTypography)
    ? (input.voiceTypography as VoiceTypography)
    : fallback.voiceTypography;

  const rationale =
    typeof input.rationale === 'string'
      ? input.rationale.trim().slice(0, 220)
      : fallback.rationale;

  const resolvedUpdatedBy =
    input.updatedBy === 'default' || input.updatedBy === 'aglaia' || input.updatedBy === 'user'
      ? input.updatedBy
      : updatedBy;

  const updatedAt =
    typeof input.updatedAt === 'string' && input.updatedAt
      ? input.updatedAt
      : new Date().toISOString();

  return {
    orbShape,
    orbMaterial,
    accentPalette,
    voiceTypography,
    rationale,
    updatedAt,
    updatedBy: resolvedUpdatedBy,
  };
}
