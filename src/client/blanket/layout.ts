import type { Band, Strip } from '../../shared/api';
import { COLD_START_THRESHOLD } from '../../shared/api';

export const STRIP = 28; // px per strip at zoom 1
export const GAP = 2;
export const BORDER = 14;
export const LABEL = 44;
export const BAND_GAP = 8;

export type StripRect = {
  x: number;
  y: number;
  size: number;
  band: Band;
  strip: Strip | null; // null = an empty slot waiting for a weaver
};

export type BlanketLayout = {
  width: number;
  height: number;
  perRow: number;
  rects: StripRect[];
  labels: { x: number; y: number; text: string }[];
  dividers: number[];
};

/**
 * Lay the month out as a blanket: one band per day, strips left-to-right in
 * the order they were woven, wrapping every `perRow` strips. Today's band gets
 * empty slots during cold start so the first weaver sees where theirs goes.
 */
export function layoutBlanket(bands: readonly Band[], today: number, perRow = 10): BlanketLayout {
  const rects: StripRect[] = [];
  const labels: BlanketLayout['labels'] = [];
  const dividers: number[] = [];
  const left = BORDER + LABEL;
  let y = BORDER + BAND_GAP;
  bands.forEach((band, i) => {
    const slots = band.day === today ? Math.max(0, COLD_START_THRESHOLD - band.strips.length) : 0;
    const total = Math.max(1, band.strips.length + slots);
    const rows = Math.ceil(total / perRow);
    labels.push({ x: BORDER + 4, y: y + STRIP / 2, text: band.dateLabel });
    for (let k = 0; k < total; k++) {
      const row = Math.floor(k / perRow);
      const col = k % perRow;
      rects.push({
        x: left + col * (STRIP + GAP),
        y: y + row * (STRIP + GAP),
        size: STRIP,
        band,
        strip: band.strips[k] ?? null,
      });
    }
    y += rows * (STRIP + GAP) - GAP + BAND_GAP;
    if (i < bands.length - 1) {
      dividers.push(y);
      y += BAND_GAP;
    }
  });
  const width = left + perRow * (STRIP + GAP) - GAP + BORDER + 6;
  const height = y + BORDER;
  return { width, height, perRow, rects, labels, dividers };
}

export function hitTest(layout: BlanketLayout, x: number, y: number): StripRect | null {
  for (const r of layout.rects) {
    if (x >= r.x && x <= r.x + r.size && y >= r.y && y <= r.y + r.size) return r;
  }
  return null;
}
