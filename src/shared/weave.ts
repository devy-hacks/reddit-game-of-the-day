/**
 * Pure weaving maths. No DOM, no Devvit — shared by client, server and scripts.
 *
 * A draft has three parts:
 *  - threading[c]  : which shaft warp column c is threaded through
 *  - treadling[r]  : which treadle weft row r uses
 *  - tieup[t][s]   : true when treadle t lifts shaft s
 *
 * Cloth rule: cell (r, c) shows warp when tieup[treadling[r]][threading[c]].
 */

export type Level = 'easy' | 'medium' | 'hard' | 'master';

/** A tie-up grid, indexed [treadle][shaft]. */
export type Tieup = boolean[][];

/** Cloth grid, indexed [row][col]. true = warp shows, false = weft shows. */
export type Cloth = boolean[][];

/** A threading where some columns may still be unknown to the player. */
export type ThreadingGuess = (number | null)[];

export type Motif = {
  id: string;
  name: string;
  inspiration: string;
  level: Level;
  size: { rows: number; cols: number };
  shafts: number;
  treadles: number;
  threading: number[];
  treadling: number[];
  /** 0/1 grid, [treadle][shaft]. Never sent to the client. */
  solutionTieup: number[][];
  /** Column indexes whose threading the player must work out. */
  hiddenThreading: number[];
};

/** What the client is allowed to see about a motif. */
export type PublicMotif = Omit<Motif, 'solutionTieup' | 'threading'> & {
  threading: ThreadingGuess;
  target: Cloth;
};

export const LEVEL_SPEC: Record<
  Level,
  { shafts: number; treadles: number; rows: number; cols: number; hidden: number }
> = {
  easy: { shafts: 2, treadles: 2, rows: 6, cols: 6, hidden: 0 },
  medium: { shafts: 3, treadles: 3, rows: 8, cols: 8, hidden: 0 },
  hard: { shafts: 4, treadles: 4, rows: 8, cols: 8, hidden: 0 },
  master: { shafts: 4, treadles: 4, rows: 10, cols: 10, hidden: 2 },
};

export function emptyTieup(treadles: number, shafts: number): Tieup {
  return Array.from({ length: treadles }, () => Array<boolean>(shafts).fill(false));
}

export function tieupFromNumbers(grid: number[][]): Tieup {
  return grid.map((row) => row.map((v) => v === 1));
}

export function tieupToNumbers(tieup: Tieup): number[][] {
  return tieup.map((row) => row.map((v) => (v ? 1 : 0)));
}

/**
 * Weave the cloth. A column whose threading is unknown (null) shows weft
 * everywhere, as an unthreaded warp would never be lifted.
 */
export function weave(threading: ThreadingGuess, treadling: number[], tieup: Tieup): Cloth {
  return treadling.map((t) =>
    threading.map((s) => (s === null ? false : (tieup[t]?.[s] ?? false)))
  );
}

export function targetCloth(motif: Motif): Cloth {
  return weave(motif.threading, motif.treadling, tieupFromNumbers(motif.solutionTieup));
}

export function clothEquals(a: Cloth, b: Cloth): boolean {
  if (a.length !== b.length) return false;
  for (let r = 0; r < a.length; r++) {
    const ra = a[r]!;
    const rb = b[r]!;
    if (ra.length !== rb.length) return false;
    for (let c = 0; c < ra.length; c++) if (ra[c] !== rb[c]) return false;
  }
  return true;
}

/** Number of cells that already match the target. */
export function matchCount(cloth: Cloth, target: Cloth): number {
  let n = 0;
  for (let r = 0; r < target.length; r++) {
    for (let c = 0; c < target[r]!.length; c++) {
      if (cloth[r]?.[c] === target[r]![c]) n++;
    }
  }
  return n;
}

/** Per-cell match mask, used for the soft "matched" glow. */
export function matchMask(cloth: Cloth, target: Cloth): boolean[][] {
  return target.map((row, r) => row.map((v, c) => cloth[r]?.[c] === v));
}

/** Combine the motif's known threading with the player's guesses for hidden columns. */
export function mergeThreading(
  known: ThreadingGuess,
  hidden: number[],
  guess: ThreadingGuess | undefined
): ThreadingGuess {
  return known.map((s, c) => {
    if (!hidden.includes(c)) return s;
    const g = guess?.[c];
    return typeof g === 'number' ? g : null;
  });
}

/** The motif's threading with hidden columns blanked out, for the client. */
export function publicThreading(motif: Motif): ThreadingGuess {
  return motif.threading.map((s, c) => (motif.hiddenThreading.includes(c) ? null : s));
}

export function toPublicMotif(motif: Motif): PublicMotif {
  const { solutionTieup: _s, threading: _t, ...rest } = motif;
  return { ...rest, threading: publicThreading(motif), target: targetCloth(motif) };
}

/**
 * Work backwards from a target cloth to the tie-up, for one complete threading.
 * Returns the number of tie-ups that produce the target (0, 1, or 2^k when k
 * tie-up cells are never shown in the cloth) and the tie-up when it is unique.
 */
export function deriveTieup(
  threading: number[],
  treadling: number[],
  target: Cloth,
  treadles: number,
  shafts: number
): { count: number; tieup: Tieup | null } {
  const grid: (boolean | null)[][] = Array.from({ length: treadles }, () =>
    Array<boolean | null>(shafts).fill(null)
  );
  for (let r = 0; r < treadling.length; r++) {
    const t = treadling[r]!;
    for (let c = 0; c < threading.length; c++) {
      const s = threading[c]!;
      const want = target[r]?.[c];
      if (want === undefined) return { count: 0, tieup: null };
      const cur = grid[t]![s];
      if (cur === null || cur === undefined) grid[t]![s] = want;
      else if (cur !== want) return { count: 0, tieup: null };
    }
  }
  let free = 0;
  for (const row of grid) for (const v of row) if (v === null) free++;
  if (free > 0) return { count: 2 ** free, tieup: null };
  return { count: 1, tieup: grid.map((row) => row.map((v) => v === true)) };
}

export type Solution = { threading: number[]; tieup: Tieup };

/**
 * Every (threading, tie-up) pair that weaves the motif's target, trying every
 * shaft for each hidden column. `count` includes solutions hidden behind
 * unconstrained tie-up cells; `solutions` lists only fully-determined ones.
 */
export function solveMotif(motif: Motif): { count: number; solutions: Solution[] } {
  const target = targetCloth(motif);
  const hidden = motif.hiddenThreading;
  const combos = motif.shafts ** hidden.length;
  let count = 0;
  const solutions: Solution[] = [];
  for (let k = 0; k < combos; k++) {
    const threading = [...motif.threading];
    let rest = k;
    for (const c of hidden) {
      threading[c] = rest % motif.shafts;
      rest = Math.floor(rest / motif.shafts);
    }
    const res = deriveTieup(threading, motif.treadling, target, motif.treadles, motif.shafts);
    count += res.count;
    if (res.tieup) solutions.push({ threading, tieup: res.tieup });
  }
  return { count, solutions };
}

/** Minimum toggles from an empty tie-up (plus one move per hidden column). */
export function par(motif: Motif): number {
  let lifted = 0;
  for (const row of motif.solutionTieup) for (const v of row) if (v === 1) lifted++;
  return lifted + motif.hiddenThreading.length;
}

/** True when every row is the same, or every column is the same (a flat stripe). */
export function isFlatStripe(cloth: Cloth): boolean {
  const rowsSame = cloth.every((row) => row.every((v, c) => v === cloth[0]![c]));
  const colsSame = cloth.every((row) => row.every((v) => v === row[0]));
  return rowsSame || colsSame;
}

export type Hint =
  | { kind: 'tieup'; treadle: number; shaft: number; lift: boolean }
  | { kind: 'threading'; col: number; shaft: number }
  | { kind: 'none' };

/**
 * Point at one thing that is currently wrong, and say what it should be.
 * Hidden threading comes first, because the tie-up can't be read correctly
 * until the columns are right. Among wrong pegs, pick the one that fixes the
 * most squares of cloth, so a hint always makes a visible difference.
 */
export function findHint(motif: Motif, tieup: Tieup, guess: ThreadingGuess | undefined): Hint {
  for (const c of motif.hiddenThreading) {
    if (guess?.[c] !== motif.threading[c]) return { kind: 'threading', col: c, shaft: motif.threading[c]! };
  }
  const solution = tieupFromNumbers(motif.solutionTieup);
  let best: Hint = { kind: 'none' };
  let bestSquares = -1;
  for (let t = 0; t < motif.treadles; t++) {
    for (let s = 0; s < motif.shafts; s++) {
      const want = solution[t]![s]!;
      if ((tieup[t]?.[s] ?? false) === want) continue;
      const squares = pegSquares(motif.threading, motif.treadling, t, s);
      if (squares > bestSquares) {
        best = { kind: 'tieup', treadle: t, shaft: s, lift: want };
        bestSquares = squares;
      }
    }
  }
  return best;
}

/** How many cloth squares one tie-up peg controls (its treadle's rows × its shaft's columns). */
export function pegSquares(
  threading: readonly (number | null)[],
  treadling: readonly number[],
  treadle: number,
  shaft: number
): number {
  return treadling.filter((t) => t === treadle).length * threading.filter((s) => s === shaft).length;
}

/** Shape-check a tie-up the client sent. */
export function isValidTieup(value: unknown, treadles: number, shafts: number): value is Tieup {
  return (
    Array.isArray(value) &&
    value.length === treadles &&
    value.every(
      (row) => Array.isArray(row) && row.length === shafts && row.every((v) => typeof v === 'boolean')
    )
  );
}

/** Shape-check a threading guess the client sent. */
export function isValidThreadingGuess(
  value: unknown,
  cols: number,
  shafts: number
): value is ThreadingGuess {
  return (
    Array.isArray(value) &&
    value.length === cols &&
    value.every(
      (v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < shafts)
    )
  );
}

/** Does this attempt weave the target? This is the only definition of "solved". */
export function isSolved(motif: Motif, tieup: Tieup, guess: ThreadingGuess | undefined): boolean {
  const threading = mergeThreading(motif.threading, motif.hiddenThreading, guess);
  if (threading.some((s) => s === null)) return false;
  return clothEquals(weave(threading, motif.treadling, tieup), targetCloth(motif));
}
