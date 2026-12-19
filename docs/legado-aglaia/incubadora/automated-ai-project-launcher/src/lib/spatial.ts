// ─── NEXUS v25 · Spatial/Organic Animation Engine ────────────────────────────
// Paradigm 5 (2046): Liquid/fluid animation system.
// No discrete state transitions. Continuous interpolated flows.

export const spring = (target: number, current: number, k = 0.15, damping = 0.7): number =>
  current + (target - current) * k * damping;

// Easing curves for organic motion
export const easings = {
  quintOut:   (t: number) => 1 - Math.pow(1 - t, 5),
  quartInOut: (t: number) => t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2,
  expoOut:    (t: number) => t === 1 ? 1 : 1 - Math.pow(2, -10 * t),
  cubicPulse: (t: number) => {
    if (t < 0.5) return 4 * t * t * t;
    const f = 2 * t - 2;
    return 1 - (f * f * f * f) / 2;
  },
};

// Organic noise (value noise without WebGL)
export const noise = (x: number, y = 0): number => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

// Interpolate across a gradient
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Distance-based ambient glow intensity
export const ambientGlow = (distance: number, maxDist = 300): number =>
  Math.max(0, 1 - distance / maxDist);

// Morph color in HSL space
export const morphHsl = (
  h1: number, s1: number, l1: number,
  h2: number, s2: number, l2: number,
  t: number
): string => {
  const h = lerp(h1, h2, t);
  const s = lerp(s1, s2, t);
  const l = lerp(l1, l2, t);
  return `hsl(${h}deg ${s}% ${l}%)`;
};

// Build SVG wave path for organic dividers
export const buildWavePath = (
  width: number, height: number,
  points = 8, seed = 0, amplitude = 20
): string => {
  const step = width / points;
  const parts: string[] = [`M0,${height / 2}`];
  for (let i = 1; i <= points; i++) {
    const x = i * step;
    const y = height / 2 + (noise(i * 0.4, seed) - 0.5) * amplitude;
    const cx = (i - 0.5) * step;
    const cy = height / 2 + (noise(i * 0.5, seed + 7) - 0.5) * amplitude * 0.8;
    parts.push(`Q${cx},${cy} ${x},${y}`);
  }
  return parts.join(" ");
};

// Magnetic cursor attraction
export const magneticOffset = (
  elX: number, elY: number,
  cursorX: number, cursorY: number,
  strength = 0.3
): { x: number; y: number } => {
  const dx = cursorX - elX;
  const dy = cursorY - elY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist > 200) return { x: 0, y: 0 };
  const force = Math.max(0, 1 - dist / 200) * strength * 15;
  return { x: dx * force / dist, y: dy * force / dist };
};
