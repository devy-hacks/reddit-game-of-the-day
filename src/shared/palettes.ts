/**
 * The six colourways a weaver can choose after solving. Earthy palettes in the
 * spirit of Southern African wool blankets: ochre, maize, deep red, indigo,
 * slate and cream. Each pair is one dark + one light thread so the cloth reads
 * clearly, including under colour-blindness (tested in palettes.test.ts).
 */

export type Palette = {
  id: string;
  name: string;
  warp: string;
  weft: string;
};

export const PALETTES: readonly Palette[] = [
  { id: 'ochre-indigo', name: 'Ochre & indigo', warp: '#D9A441', weft: '#27305E' },
  { id: 'red-cream', name: 'Deep red & cream', warp: '#9E2B25', weft: '#F0E3CC' },
  { id: 'indigo-maize', name: 'Indigo & maize', warp: '#2B3A7A', weft: '#EDC860' },
  { id: 'slate-ochre', name: 'Slate & ochre', warp: '#36424C', weft: '#D58C3B' },
  { id: 'earth-cream', name: 'Earth & cream', warp: '#5C3A26', weft: '#EADCC2' },
  { id: 'maize-red', name: 'Maize & deep red', warp: '#F2D06B', weft: '#7A1F1C' },
];

export const DEFAULT_PALETTE_ID = 'ochre-indigo';

/** The palette used while you're weaving, before choosing a colourway. */
export const WORKING_PALETTE: Palette = {
  id: 'working',
  name: 'Undyed',
  warp: '#E9DFCF',
  weft: '#6E5B4E',
};

export function paletteById(id: string): Palette | undefined {
  return PALETTES.find((p) => p.id === id);
}

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Bad hex colour: ${hex}`);
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance. */
export function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two colours (1–21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export type Deficiency = 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';

// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
const CVD: Record<Exclude<Deficiency, 'achromatopsia'>, number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

function toSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

/** Simulate how a colour looks with a colour-vision deficiency. */
export function simulate(rgb: Rgb, kind: Deficiency): Rgb {
  const lin = rgb.map(channel) as [number, number, number];
  if (kind === 'achromatopsia') {
    const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    const v = toSrgb(y);
    return [v, v, v];
  }
  const m = CVD[kind];
  const out = [0, 1, 2].map(
    (i) => m[i * 3]! * lin[0] + m[i * 3 + 1]! * lin[1] + m[i * 3 + 2]! * lin[2]
  );
  return [toSrgb(out[0]!), toSrgb(out[1]!), toSrgb(out[2]!)];
}

/** Emoji squares available for sharing the cloth as text. */
export const EMOJI_SQUARES: readonly { emoji: string; rgb: Rgb }[] = [
  { emoji: '🟥', rgb: [221, 46, 68] },
  { emoji: '🟧', rgb: [244, 144, 12] },
  { emoji: '🟨', rgb: [253, 203, 88] },
  { emoji: '🟩', rgb: [120, 177, 89] },
  { emoji: '🟦', rgb: [85, 172, 238] },
  { emoji: '🟪', rgb: [170, 142, 214] },
  { emoji: '🟫', rgb: [193, 105, 79] },
  { emoji: '⬛', rgb: [49, 55, 61] },
  { emoji: '⬜', rgb: [230, 231, 232] },
];

function distance(a: Rgb, b: Rgb): number {
  // "Redmean" approximation: cheap and closer to perception than plain RGB.
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

function nearestEmojiIndex(rgb: Rgb, exclude?: number): number {
  let best = -1;
  let bestD = Infinity;
  EMOJI_SQUARES.forEach((sq, i) => {
    if (i === exclude) return;
    const d = distance(rgb, sq.rgb);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** The two emoji that best stand in for a palette. Always two different emoji. */
export function paletteEmoji(p: Palette): { warp: string; weft: string } {
  const w = nearestEmojiIndex(hexToRgb(p.warp));
  const f = nearestEmojiIndex(hexToRgb(p.weft), w);
  return { warp: EMOJI_SQUARES[w]!.emoji, weft: EMOJI_SQUARES[f]!.emoji };
}
