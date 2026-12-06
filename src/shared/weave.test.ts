import { describe, expect, it } from 'vitest';
import {
  clothEquals,
  deriveTieup,
  emptyTieup,
  findHint,
  isFlatStripe,
  isSolved,
  isValidThreadingGuess,
  isValidTieup,
  matchCount,
  matchMask,
  mergeThreading,
  par,
  pegSquares,
  publicThreading,
  solveMotif,
  targetCloth,
  tieupFromNumbers,
  tieupToNumbers,
  toPublicMotif,
  weave,
} from './weave';
import type { Motif } from './weave';

const plain: Motif = {
  id: 'm-900',
  name: 'Plain',
  inspiration: '',
  level: 'easy',
  size: { rows: 6, cols: 6 },
  shafts: 2,
  treadles: 2,
  threading: [0, 1, 0, 1, 0, 1],
  treadling: [0, 1, 0, 1, 0, 1],
  solutionTieup: [
    [1, 0],
    [0, 1],
  ],
  hiddenThreading: [],
};

const twill22 = [
  [1, 1, 0, 0],
  [0, 1, 1, 0],
  [0, 0, 1, 1],
  [1, 0, 0, 1],
];

const master: Motif = {
  id: 'm-901',
  name: 'Big diamond',
  inspiration: '',
  level: 'master',
  size: { rows: 10, cols: 10 },
  shafts: 4,
  treadles: 4,
  threading: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3],
  treadling: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3],
  solutionTieup: twill22,
  hiddenThreading: [4, 7],
};

describe('weave (the cloth rule)', () => {
  it('shows warp exactly where the treadle lifts the shaft', () => {
    const cloth = weave([0, 1], [0, 1], tieupFromNumbers([[1, 0], [0, 1]]));
    expect(cloth).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('weaves plain weave into a checkerboard', () => {
    const cloth = targetCloth(plain);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) expect(cloth[r]![c]).toBe((r + c) % 2 === 0);
  });

  it('an empty tie-up shows only weft', () => {
    const cloth = weave(plain.threading, plain.treadling, emptyTieup(2, 2));
    expect(cloth.flat().every((v) => v === false)).toBe(true);
  });

  it('flipping one tie-up cell changes a whole repeating block', () => {
    const t = emptyTieup(2, 2);
    t[0]![0] = true;
    const cloth = weave(plain.threading, plain.treadling, t);
    // treadle 0 rows (0,2,4) × shaft 0 cols (0,2,4) = 9 cells
    expect(cloth.flat().filter(Boolean)).toHaveLength(9);
  });

  it('treats an unknown (null) threading column as weft', () => {
    const cloth = weave([0, null], [0], tieupFromNumbers([[1, 1]]));
    expect(cloth).toEqual([[true, false]]);
  });

  it('ignores out-of-range indexes rather than throwing', () => {
    expect(weave([5], [7], emptyTieup(2, 2))).toEqual([[false]]);
  });

  it('produces rows × cols cells', () => {
    const cloth = targetCloth(master);
    expect(cloth).toHaveLength(10);
    expect(cloth.every((r) => r.length === 10)).toBe(true);
  });
});

describe('matching', () => {
  it('counts every cell when cloth matches', () => {
    const t = targetCloth(plain);
    expect(matchCount(t, t)).toBe(36);
  });

  it('an empty tie-up on a checkerboard matches half', () => {
    const cloth = weave(plain.threading, plain.treadling, emptyTieup(2, 2));
    expect(matchCount(cloth, targetCloth(plain))).toBe(18);
  });

  it('mask marks matched cells', () => {
    const mask = matchMask([[true, false]], [[true, true]]);
    expect(mask).toEqual([[true, false]]);
  });

  it('clothEquals compares shape and values', () => {
    expect(clothEquals([[true]], [[true]])).toBe(true);
    expect(clothEquals([[true]], [[false]])).toBe(false);
    expect(clothEquals([[true]], [[true], [true]])).toBe(false);
    expect(clothEquals([[true, true]], [[true]])).toBe(false);
  });
});

describe('tie-up helpers', () => {
  it('round-trips numbers ↔ booleans', () => {
    expect(tieupToNumbers(tieupFromNumbers(twill22))).toEqual(twill22);
  });

  it('emptyTieup has the right shape', () => {
    const t = emptyTieup(3, 4);
    expect(t).toHaveLength(3);
    expect(t[0]).toHaveLength(4);
    t[0]![0] = true;
    expect(t[1]![0]).toBe(false); // rows are independent arrays
  });
});

describe('solver', () => {
  it('derives the unique tie-up from a target when every shaft and treadle is used', () => {
    const res = deriveTieup(plain.threading, plain.treadling, targetCloth(plain), 2, 2);
    expect(res.count).toBe(1);
    expect(tieupToNumbers(res.tieup!)).toEqual(plain.solutionTieup);
  });

  it('reports multiple answers when a tie-up cell never shows', () => {
    const res = deriveTieup([0, 0], [0, 1], [[true, true], [false, false]], 2, 2);
    expect(res.count).toBe(4); // shaft 1 is never threaded: 2 free cells
    expect(res.tieup).toBeNull();
  });

  it('reports zero when the target is impossible', () => {
    // Two columns threaded to the same shaft must look identical.
    const res = deriveTieup([0, 0], [0], [[true, false]], 1, 1);
    expect(res.count).toBe(0);
  });

  it('reports zero when the target is the wrong size', () => {
    expect(deriveTieup([0, 1], [0, 1], [[true]], 2, 2).count).toBe(0);
  });

  it('finds exactly one answer for a normal motif', () => {
    const { count, solutions } = solveMotif(plain);
    expect(count).toBe(1);
    expect(tieupToNumbers(solutions[0]!.tieup)).toEqual(plain.solutionTieup);
  });

  it('solves hidden threading too', () => {
    const { count, solutions } = solveMotif(master);
    expect(count).toBe(1);
    expect(solutions[0]!.threading).toEqual(master.threading);
  });

  it('notices when hiding a column makes the answer ambiguous', () => {
    // Shafts 0 and 1 lift identically, so a hidden shaft-1 column could just as well be shaft 0.
    const ambiguous: Motif = {
      ...master,
      solutionTieup: [
        [1, 1, 0, 0],
        [0, 0, 1, 1],
        [1, 1, 0, 1],
        [0, 0, 1, 0],
      ],
      hiddenThreading: [5, 7],
    };
    expect(solveMotif(ambiguous).count).toBeGreaterThan(1);
  });
});

describe('par', () => {
  it('is the number of lifted cells', () => {
    expect(par(plain)).toBe(2);
  });

  it('adds one move per hidden column', () => {
    expect(par(master)).toBe(8 + 2);
  });
});

describe('flat stripes', () => {
  it('spots rows that are all the same', () => {
    expect(isFlatStripe([[true, false], [true, false]])).toBe(true);
  });

  it('spots columns that are all the same', () => {
    expect(isFlatStripe([[true, true], [false, false]])).toBe(true);
  });

  it('a checkerboard is not a stripe', () => {
    expect(isFlatStripe(targetCloth(plain))).toBe(false);
  });
});

describe('threading visibility', () => {
  it('blanks hidden columns for the client', () => {
    expect(publicThreading(master)).toEqual([0, 1, 2, 3, null, 1, 0, null, 2, 3]);
  });

  it('merges guesses only into hidden columns', () => {
    const merged = mergeThreading(publicThreading(master), master.hiddenThreading, [
      3, 3, 3, 3, 2, 3, 3, 1, 3, 3,
    ]);
    expect(merged).toEqual(master.threading);
  });

  it('leaves hidden columns null without a guess', () => {
    expect(mergeThreading(publicThreading(master), master.hiddenThreading, undefined)[4]).toBeNull();
  });

  it('public motif never carries the solution', () => {
    const pub = toPublicMotif(master);
    expect('solutionTieup' in pub).toBe(false);
    expect(pub.threading[4]).toBeNull();
    expect(pub.target).toEqual(targetCloth(master));
  });
});

describe('hints', () => {
  it('points at a wrong tie-up cell', () => {
    const hint = findHint(plain, emptyTieup(2, 2), undefined);
    expect(hint).toMatchObject({ kind: 'tieup', lift: true });
  });

  it('points at hidden threading before the tie-up', () => {
    const hint = findHint(master, tieupFromNumbers(twill22), undefined);
    expect(hint).toEqual({ kind: 'threading', col: 4, shaft: master.threading[4] });
  });

  it('picks the wrong peg that fixes the most squares', () => {
    const guess = master.threading.map((s) => s);
    // Treadle B (index 1) and shaft 2 (index 1) each appear 3 times: 9 squares.
    expect(findHint(master, emptyTieup(4, 4), guess)).toEqual({ kind: 'tieup', treadle: 1, shaft: 1, lift: true });
  });

  it('counts the squares a peg controls', () => {
    expect(pegSquares(master.threading, master.treadling, 1, 1)).toBe(9);
    expect(pegSquares(master.threading, master.treadling, 0, 3)).toBe(4);
  });

  it('says none when everything is right', () => {
    expect(findHint(plain, tieupFromNumbers(plain.solutionTieup), undefined)).toEqual({ kind: 'none' });
  });

  it('flags a lifted cell that should be down', () => {
    const t = tieupFromNumbers(plain.solutionTieup);
    t[1]![0] = true;
    expect(findHint(plain, t, undefined)).toEqual({ kind: 'tieup', treadle: 1, shaft: 0, lift: false });
  });
});

describe('solved check', () => {
  it('accepts the solution', () => {
    expect(isSolved(plain, tieupFromNumbers(plain.solutionTieup), undefined)).toBe(true);
  });

  it('rejects a near miss', () => {
    const t = tieupFromNumbers(plain.solutionTieup);
    t[0]![1] = true;
    expect(isSolved(plain, t, undefined)).toBe(false);
  });

  it('needs hidden columns filled in', () => {
    expect(isSolved(master, tieupFromNumbers(twill22), undefined)).toBe(false);
    expect(isSolved(master, tieupFromNumbers(twill22), master.threading)).toBe(true);
  });

  it('rejects a wrong hidden guess even with the right tie-up', () => {
    const guess = [...master.threading];
    guess[4] = 0;
    expect(isSolved(master, tieupFromNumbers(twill22), guess)).toBe(false);
  });
});

describe('input shape checks', () => {
  it('accepts a well-formed tie-up', () => {
    expect(isValidTieup([[true, false], [false, true]], 2, 2)).toBe(true);
  });

  it.each([
    ['not an array', 'nope'],
    ['wrong row count', [[true, false]]],
    ['wrong column count', [[true], [false]]],
    ['numbers instead of booleans', [[1, 0], [0, 1]]],
    ['null row', [null, [true, false]]],
  ])('rejects a tie-up with %s', (_label, value) => {
    expect(isValidTieup(value, 2, 2)).toBe(false);
  });

  it('accepts a threading guess with nulls', () => {
    expect(isValidThreadingGuess([0, null, 3], 3, 4)).toBe(true);
  });

  it.each([
    ['too short', [0, 1]],
    ['shaft out of range', [0, 1, 4]],
    ['negative', [0, -1, 1]],
    ['fraction', [0, 1.5, 1]],
    ['string', [0, '1', 1]],
  ])('rejects a threading guess that is %s', (_label, value) => {
    expect(isValidThreadingGuess(value, 3, 4)).toBe(false);
  });
});
