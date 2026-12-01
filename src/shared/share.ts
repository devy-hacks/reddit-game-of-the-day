import { paletteById, paletteEmoji, PALETTES } from './palettes';
import type { Cloth } from './weave';

export type ShareInput = {
  day: number;
  moves: number;
  par: number;
  hints: number;
  palette: string;
  cloth: Cloth;
  username?: string | undefined;
};

/** The cloth as rows of emoji squares in the weaver's colourway. */
export function clothToEmoji(cloth: Cloth, paletteId: string): string[] {
  const palette = paletteById(paletteId) ?? PALETTES[0]!;
  const { warp, weft } = paletteEmoji(palette);
  return cloth.map((row) => row.map((v) => (v ? warp : weft)).join(''));
}

/**
 * Comment text for "Share my strip". Reddit markdown needs two trailing
 * spaces for a line break, so each emoji row ends with them.
 */
export function shareText(input: ShareInput): string {
  const hints = input.hints === 1 ? '1 hint' : `${input.hints} hints`;
  const header = `Loom #${input.day} · woven in ${input.moves} (par ${input.par}) · ${hints}`;
  const credit = input.username ? `\n\n*woven by u/${input.username}*` : '';
  return `${header}\n\n${clothToEmoji(input.cloth, input.palette).join('  \n')}${credit}`;
}
