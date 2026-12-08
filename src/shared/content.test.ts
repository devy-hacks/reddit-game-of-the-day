import { describe, expect, it } from 'vitest';
import {
  currentStreak,
  dateForDay,
  dayNumber,
  daysInMonth,
  levelForDay,
  monthKey,
  motifForDay,
  msUntilNextDay,
  weekOf,
} from './calendar';
import { checkMotif, checkMotifs } from './motif-check';
import { parseMotif } from './motif-schema';
import { MOTIFS } from './motifs';
import {
  PALETTES,
  contrastRatio,
  hexToRgb,
  paletteById,
  paletteEmoji,
  simulate,
} from './palettes';
import type { Deficiency } from './palettes';
import { clothToEmoji, shareText } from './share';
import { LEVEL_SPEC, targetCloth } from './weave';

const valid = MOTIFS[0]!;

describe('calendar', () => {
  it('1 Dec 2026 is Loom #1', () => {
    expect(dayNumber(Date.UTC(2026, 11, 1, 0, 0, 1))).toBe(1);
    expect(dayNumber(Date.UTC(2026, 11, 1, 23, 59))).toBe(1);
    expect(dayNumber(Date.UTC(2026, 11, 2))).toBe(2);
  });

  it('round-trips day ↔ date', () => {
    expect(dateForDay(8).toISOString().slice(0, 10)).toBe('2026-12-08');
  });

  it('ramps difficulty through the week', () => {
    // 1 Dec 2026 is a Tuesday.
    expect(levelForDay(1)).toBe('easy'); // Tue
    expect(levelForDay(2)).toBe('medium'); // Wed
    expect(levelForDay(3)).toBe('medium'); // Thu
    expect(levelForDay(4)).toBe('hard'); // Fri
    expect(levelForDay(5)).toBe('master'); // Sat
    expect(levelForDay(6)).toBe('master'); // Sun
    expect(levelForDay(7)).toBe('easy'); // Mon
  });

  it('month keys and day ranges agree', () => {
    expect(monthKey(1)).toBe('2026-12');
    expect(monthKey(32)).toBe('2027-01');
    expect(daysInMonth('2026-12')).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(daysInMonth('2027-01')[0]).toBe(32);
    expect(daysInMonth('2026-11')).toEqual([]); // before Loom existed
    expect(daysInMonth('garbage')).toEqual([]);
  });

  it('picks a motif of the right level, and never repeats in the first 35 days', () => {
    const ids = new Set<string>();
    for (let d = 1; d <= 35; d++) {
      const m = motifForDay(d, MOTIFS);
      expect(m.level).toBe(levelForDay(d));
      ids.add(m.id);
    }
    expect(ids.size).toBe(35);
  });

  it('streak counts consecutive days, forgiving today not yet played', () => {
    expect(currentStreak([1, 2, 3], 3)).toBe(3);
    expect(currentStreak([1, 2, 3], 4)).toBe(3);
    expect(currentStreak([1, 3], 3)).toBe(1);
    expect(currentStreak([1, 2], 5)).toBe(0);
    expect(currentStreak([], 1)).toBe(0);
  });

  it('week runs Monday to Sunday along the difficulty ramp', () => {
    // Loom #8 is Tue 8 Dec 2026; its week starts Mon 7 Dec (Loom #7).
    const week = weekOf(8, [6, 7, 8]);
    expect(week.map((w) => w.day)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(week.map((w) => w.level)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard', 'master', 'master']);
    expect(week.map((w) => w.woven)).toEqual([true, true, false, false, false, false, false]);
  });

  it('first week is short: nothing before Loom #1', () => {
    expect(weekOf(3, []).map((w) => w.day)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('counts down to the next midnight UTC', () => {
    expect(msUntilNextDay(Date.UTC(2026, 11, 8, 0, 0))).toBe(86_400_000);
    expect(msUntilNextDay(Date.UTC(2026, 11, 8, 23, 0))).toBe(3_600_000);
  });
});

describe('palettes', () => {
  it('has six colourways with unique ids', () => {
    expect(PALETTES).toHaveLength(6);
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(6);
  });

  it.each(PALETTES.map((p) => [p.name, p] as const))('%s: warp and weft contrast ≥ 3:1', (_n, p) => {
    expect(contrastRatio(hexToRgb(p.warp), hexToRgb(p.weft))).toBeGreaterThanOrEqual(3);
  });

  const kinds: Deficiency[] = ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'];
  it.each(PALETTES.flatMap((p) => kinds.map((k) => [p.name, k, p] as const)))(
    '%s stays readable with %s',
    (_n, kind, p) => {
      const a = simulate(hexToRgb(p.warp), kind);
      const b = simulate(hexToRgb(p.weft), kind);
      expect(contrastRatio(a, b)).toBeGreaterThanOrEqual(2.5);
    }
  );

  it('contrast ratio matches WCAG reference values', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([10, 20, 30], [10, 20, 30])).toBe(1);
  });

  it('rejects malformed hex', () => {
    expect(() => hexToRgb('red')).toThrow();
  });

  it('every palette maps to two different emoji', () => {
    for (const p of PALETTES) {
      const e = paletteEmoji(p);
      expect(e.warp).not.toBe(e.weft);
    }
  });

  it('looks palettes up by id', () => {
    expect(paletteById('red-cream')?.name).toBe('Deep red & cream');
    expect(paletteById('nope')).toBeUndefined();
  });
});

describe('share text', () => {
  const cloth = targetCloth(valid);

  it('has the header and one emoji row per cloth row', () => {
    const text = shareText({ day: 12, moves: 9, par: 7, hints: 0, palette: 'red-cream', cloth });
    expect(text.startsWith('Loom #12 · woven in 9 (par 7) · 0 hints')).toBe(true);
    expect(text.split('  \n')).toHaveLength(cloth.length);
  });

  it('says "1 hint", singular', () => {
    expect(shareText({ day: 1, moves: 2, par: 2, hints: 1, palette: 'red-cream', cloth })).toContain('1 hint');
  });

  it('credits the weaver when posted by the app', () => {
    const text = shareText({ day: 1, moves: 2, par: 2, hints: 0, palette: 'red-cream', cloth, username: 'thandi' });
    expect(text).toContain('u/thandi');
  });

  it('falls back to the first palette for an unknown id', () => {
    expect(clothToEmoji(cloth, 'nope')).toEqual(clothToEmoji(cloth, PALETTES[0]!.id));
  });
});

describe('motif schema', () => {
  it('accepts every shipped motif', () => {
    expect(() => MOTIFS.forEach((m) => parseMotif(m))).not.toThrow();
  });

  it.each([
    ['a bad id', { id: 'x' }],
    ['a wrong level', { level: 'extreme' }],
    ['the wrong size for its level', { size: { rows: 9, cols: 9 } }],
    ['a shaft out of range', { threading: valid.threading.map(() => 9) }],
    ['a short treadling', { treadling: [0] }],
    ['a non-0/1 tie-up', { solutionTieup: [[2, 0], [0, 1]] }],
    ['hidden columns on an easy day', { hiddenThreading: [1, 2] }],
    ['an empty name', { name: ' ' }],
  ])('rejects %s', (_label, patch) => {
    expect(() => parseMotif({ ...valid, ...patch })).toThrow();
  });

  it('rejects non-objects', () => {
    expect(() => parseMotif(null)).toThrow();
    expect(() => parseMotif([1])).toThrow();
  });

  it('names the motif in the error', () => {
    expect(() => parseMotif({ ...valid, level: 'nope' })).toThrow(/m-001/);
  });
});

describe('motif design rules', () => {
  it('every shipped motif passes', () => {
    const { problems } = checkMotifs(MOTIFS);
    expect(problems).toEqual([]);
  });

  it('ships at least 30 motifs, covering every level', () => {
    expect(MOTIFS.length).toBeGreaterThanOrEqual(30);
    for (const level of Object.keys(LEVEL_SPEC)) expect(MOTIFS.some((m) => m.level === level)).toBe(true);
  });

  it('catches a flat stripe', () => {
    const stripe = { ...valid, solutionTieup: [[1, 1], [0, 0]] };
    expect(checkMotif(stripe).join()).toMatch(/flat stripe/);
  });

  it('catches a trivial motif', () => {
    const trivial = { ...valid, solutionTieup: [[1, 0], [0, 0]] };
    expect(checkMotif(trivial).join()).toMatch(/too easy/);
  });

  it('catches an ambiguous motif (unused shaft)', () => {
    const ambiguous = { ...valid, threading: valid.threading.map(() => 0) };
    expect(checkMotif(ambiguous).join()).toMatch(/different answers/);
  });

  it('catches duplicates by id, cloth and name', () => {
    const { problems } = checkMotifs([valid, valid]);
    expect(problems.join('\n')).toMatch(/same cloth/);
    expect(problems.join('\n')).toMatch(/same name/);
    expect(problems.join('\n')).toMatch(/id used 2 times/);
  });

  it('reports schema errors instead of throwing', () => {
    expect(checkMotifs([{ id: 'bad' }]).problems).toHaveLength(1);
  });
});
