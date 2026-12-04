import { beforeEach, describe, expect, it } from 'vitest';
import { MOTIFS } from '../../shared/motifs';
import { EPOCH_MS, motifForDay } from '../../shared/calendar';
import { emptyTieup, par, tieupFromNumbers } from '../../shared/weave';
import type { Motif } from '../../shared/weave';
import { memoryRedis } from '../test/memory-redis';
import {
  GameError,
  dayForPost,
  flairFor,
  getBlanket,
  getHint,
  getStrip,
  getToday,
  getWarmup,
  motifFor,
  saveProgress,
  solve,
} from './game';
import type { Req } from './game';
import { createDailyPost, createRevealPost } from './posts';
import { keys } from './store';
import type { RedisLike } from './store';

const DAY1 = EPOCH_MS + 12 * 3_600_000; // midday, Tue 1 Dec 2026 (easy)
const DAY5 = EPOCH_MS + 4 * 86_400_000 + 3_600_000; // Sat 5 Dec (master)

let redis: RedisLike;

function req(over: Partial<Req> = {}): Req {
  return {
    redis,
    motifs: MOTIFS,
    nowMs: DAY1,
    postId: 't3_abc',
    userId: 't2_ann',
    username: 'ann',
    ...over,
  };
}

function answer(m: Motif) {
  return { tieup: tieupFromNumbers(m.solutionTieup), threadingGuess: m.threading, moves: par(m) };
}

async function expectGameError(p: Promise<unknown>, status: number, msg?: RegExp) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(GameError);
    expect((e as GameError).status).toBe(status);
    if (msg) expect((e as GameError).message).toMatch(msg);
    return;
  }
  throw new Error('expected a GameError');
}

const today = motifForDay(1, MOTIFS);

beforeEach(async () => {
  redis = memoryRedis();
  await redis.set(keys.postDay('t3_abc'), '1');
});

describe('day and motif resolution', () => {
  it('reads the day from the post, not the clock', async () => {
    await redis.set(keys.postDay('t3_old'), '3');
    expect(await dayForPost(req({ postId: 't3_old', nowMs: DAY5 }))).toBe(3);
  });

  it('falls back to the clock for an unknown post', async () => {
    expect(await dayForPost(req({ postId: 't3_new', nowMs: DAY5 }))).toBe(5);
  });

  it('ignores a corrupt stored day', async () => {
    await redis.set(keys.postDay('t3_bad'), 'banana');
    expect(await dayForPost(req({ postId: 't3_bad' }))).toBe(1);
  });

  it('pins the motif so it never shifts', async () => {
    const m = await motifFor(req(), 1);
    expect(await redis.get(keys.dayMotif(1))).toBe(m.id);
    await redis.set(keys.dayMotif(1), MOTIFS[3]!.id);
    expect((await motifFor(req(), 1)).id).toBe(MOTIFS[3]!.id);
  });
});

describe('GET /api/today', () => {
  it('sends the public motif without the solution', async () => {
    const t = await getToday(req());
    expect(t.day).toBe(1);
    expect(t.motif.id).toBe(today.id);
    expect(JSON.stringify(t)).not.toContain('solutionTieup');
    expect(t.result).toBeNull();
    expect(t.bandSize).toBe(0);
  });

  it('hides master-weave threading columns', async () => {
    await redis.set(keys.postDay('t3_sat'), '5');
    const t = await getToday(req({ postId: 't3_sat', nowMs: DAY5 }));
    expect(t.level).toBe('master');
    expect(t.motif.threading.filter((s) => s === null)).toHaveLength(2);
  });

  it('works logged out', async () => {
    const t = await getToday(req({ userId: undefined, username: undefined }));
    expect(t.loggedIn).toBe(false);
    expect(t.progress).toBeNull();
  });

  it('returns saved progress so a weaver can resume', async () => {
    const tieup = emptyTieup(today.treadles, today.shafts);
    tieup[0]![0] = true;
    await saveProgress(req(), { tieup, moves: 3 });
    const t = await getToday(req());
    expect(t.progress?.tieup).toEqual(tieup);
    expect(t.progress?.moves).toBe(3);
  });

  it('returns the result card once solved', async () => {
    await solve(req(), { ...answer(today), palette: 'red-cream' });
    const t = await getToday(req());
    expect(t.result?.palette).toBe('red-cream');
    expect(t.progress).toBeNull();
  });
});

describe('POST /api/progress', () => {
  it('needs a logged-in user', async () => {
    await expectGameError(saveProgress(req({ userId: undefined }), { tieup: [], moves: 0 }), 401);
  });

  it('validates the tie-up shape', async () => {
    await expectGameError(saveProgress(req(), { tieup: [[true]], moves: 1 }), 400, /grid/);
  });

  it('validates moves', async () => {
    const tieup = emptyTieup(today.treadles, today.shafts);
    await expectGameError(saveProgress(req(), { tieup, moves: -1 }), 400, /moves/);
    await expectGameError(saveProgress(req(), { tieup, moves: 'lots' }), 400, /moves/);
  });

  it('rejects a non-object body', async () => {
    await expectGameError(saveProgress(req(), null), 400);
  });
});

describe('POST /api/solve (server verification)', () => {
  it('accepts a real solve and places the strip in the band', async () => {
    const r = await solve(req(), { ...answer(today), palette: 'ochre-indigo' });
    expect(r.position).toBe(1);
    expect(r.bandSize).toBe(1);
    expect(r.alreadySolved).toBe(false);
    expect(r.daysWoven).toBe(1);
    expect(r.streak).toBe(1);
  });

  it('rejects a fake solve (wrong tie-up) and stores nothing', async () => {
    const body = { ...answer(today), tieup: emptyTieup(today.treadles, today.shafts), palette: 'red-cream' };
    await expectGameError(solve(req(), body), 409, /doesn't match/);
    expect(await redis.zCard(keys.dayBand(1))).toBe(0);
    expect(await redis.hGet(keys.dayDone(1), 't2_ann')).toBeUndefined();
  });

  it('ignores any client "solved" flag', async () => {
    const body = { tieup: emptyTieup(today.treadles, today.shafts), moves: 2, palette: 'red-cream', solved: true };
    await expectGameError(solve(req(), body), 409);
  });

  it('rejects an unknown colourway', async () => {
    await expectGameError(solve(req(), { ...answer(today), palette: 'neon' }), 400, /colourway/);
  });

  it('rejects a malformed threading guess', async () => {
    await expectGameError(solve(req(), { ...answer(today), threadingGuess: [9], palette: 'red-cream' }), 400);
  });

  it('clamps moves up to par', async () => {
    const r = await solve(req(), { ...answer(today), moves: 0, palette: 'red-cream' });
    expect(r.moves).toBe(par(today));
  });

  it('records extra moves honestly', async () => {
    const r = await solve(req(), { ...answer(today), moves: par(today) + 5, palette: 'red-cream' });
    expect(r.moves).toBe(par(today) + 5);
  });

  it('is idempotent: a double tap stores one strip', async () => {
    const body = { ...answer(today), palette: 'red-cream' };
    const [a, b] = await Promise.all([solve(req(), body), solve(req(), body)]);
    expect(await redis.zCard(keys.dayBand(1))).toBe(1);
    expect(await redis.get(keys.dayCount(1))).toBe('1');
    expect([a.alreadySolved, b.alreadySolved].sort()).toEqual([false, true]);
  });

  it('a later replay returns the original strip, unchanged', async () => {
    await solve(req(), { ...answer(today), palette: 'red-cream' });
    const again = await solve(req(), { ...answer(today), palette: 'maize-red', moves: 99 });
    expect(again.alreadySolved).toBe(true);
    expect(again.palette).toBe('red-cream');
  });

  it('accepts hidden-threading solves on master days', async () => {
    await redis.set(keys.postDay('t3_sat'), '5');
    const m = motifForDay(5, MOTIFS);
    const r = await solve(req({ postId: 't3_sat', nowMs: DAY5 }), { ...answer(m), palette: 'red-cream' });
    expect(r.par).toBe(par(m));
  });

  it('rejects a master solve with the hidden columns left blank', async () => {
    await redis.set(keys.postDay('t3_sat'), '5');
    const m = motifForDay(5, MOTIFS);
    const body = { tieup: tieupFromNumbers(m.solutionTieup), moves: 20, palette: 'red-cream' };
    await expectGameError(solve(req({ postId: 't3_sat', nowMs: DAY5 }), body), 409);
  });

  it('clears saved progress after solving', async () => {
    await saveProgress(req(), { tieup: emptyTieup(today.treadles, today.shafts), moves: 1 });
    await solve(req(), { ...answer(today), palette: 'red-cream' });
    expect(await redis.get(keys.userProgress('t2_ann', 1))).toBeUndefined();
  });

  it('logged-out users cannot solve', async () => {
    await expectGameError(solve(req({ userId: undefined, username: undefined }), answer(today)), 401);
  });
});

describe('band ordering', () => {
  it('places strips in order of completion', async () => {
    const people = ['ann', 'ben', 'cat', 'dee'];
    for (const p of people) {
      await solve(req({ userId: `t2_${p}`, username: p }), { ...answer(today), palette: 'red-cream' });
    }
    const blanket = await getBlanket(req(), '2026-12', undefined);
    expect(blanket.bands[0]!.strips.map((s) => s.username)).toEqual(people);
    expect(blanket.bands[0]!.count).toBe(4);
  });

  it('marks your own strip', async () => {
    await solve(req({ userId: 't2_ben', username: 'ben' }), { ...answer(today), palette: 'red-cream' });
    await solve(req(), { ...answer(today), palette: 'red-cream' });
    const strips = (await getBlanket(req(), '2026-12', undefined)).bands[0]!.strips;
    expect(strips.map((s) => s.mine)).toEqual([false, true]);
  });

  it('positions keep counting up', async () => {
    const a = await solve(req({ userId: 't2_x', username: 'x' }), { ...answer(today), palette: 'red-cream' });
    const b = await solve(req({ userId: 't2_y', username: 'y' }), { ...answer(today), palette: 'red-cream' });
    expect([a.position, b.position]).toEqual([1, 2]);
    expect(b.bandSize).toBe(2);
  });
});

describe('hints', () => {
  it('returns a wrong cell and counts it', async () => {
    const tieup = emptyTieup(today.treadles, today.shafts);
    const h1 = await getHint(req(), { tieup });
    const h2 = await getHint(req(), { tieup });
    expect(h1.hint.kind).toBe('tieup');
    expect([h1.hints, h2.hints]).toEqual([1, 2]);
  });

  it('does not charge when nothing is wrong', async () => {
    const h = await getHint(req(), { tieup: tieupFromNumbers(today.solutionTieup) });
    expect(h.hint.kind).toBe('none');
    expect(h.hints).toBe(0);
  });

  it('hint count lands on the strip', async () => {
    await getHint(req(), { tieup: emptyTieup(today.treadles, today.shafts) });
    const r = await solve(req(), { ...answer(today), palette: 'red-cream' });
    expect(r.hints).toBe(1);
  });
});

describe('blanket', () => {
  it('shows today’s empty band for the first weaver (cold start)', async () => {
    const b = await getBlanket(req(), undefined, undefined);
    expect(b.month).toBe('2026-12');
    expect(b.bands).toHaveLength(1);
    expect(b.bands[0]!.count).toBe(0);
  });

  it('lists past days in order', async () => {
    await redis.set(keys.postDay('t3_d2'), '2');
    const day2 = motifForDay(2, MOTIFS);
    await solve(req({ nowMs: DAY5 }), { ...answer(today), palette: 'red-cream' });
    await solve(req({ postId: 't3_d2', nowMs: DAY5 }), { ...answer(day2), palette: 'red-cream' });
    const b = await getBlanket(req({ nowMs: DAY5 }), '2026-12', undefined);
    expect(b.bands.map((x) => x.day)).toEqual([1, 2, 5]);
  });

  it('ignores a malformed month', async () => {
    const b = await getBlanket(req(), 'DROP TABLE', undefined);
    expect(b.month).toBe('2026-12');
  });

  it('pages strips with an offset', async () => {
    for (const p of ['a1', 'b2', 'c3']) {
      await solve(req({ userId: `t2_${p}`, username: p }), { ...answer(today), palette: 'red-cream' });
    }
    const b = await getBlanket(req(), '2026-12', '2');
    expect(b.bands[0]!.strips.map((s) => s.username)).toEqual(['c3']);
    expect(b.bands[0]!.count).toBe(3);
  });
});

describe('sharing and flair', () => {
  it('getStrip needs a finished weave', async () => {
    await expectGameError(getStrip(req()), 409);
    await solve(req(), { ...answer(today), palette: 'red-cream' });
    expect((await getStrip(req())).strip.palette).toBe('red-cream');
  });

  it('flair milestones', () => {
    expect(flairFor(2)).toBeNull();
    expect(flairFor(3)).toBe('Weaver · 3 strips');
    expect(flairFor(7)).toBe('Master weaver');
  });
});

describe('scheduled posts', () => {
  const fakeSubmit = () => {
    let n = 0;
    const calls: string[] = [];
    const submit = async (o: { title: string }) => {
      calls.push(o.title);
      n++;
      return { id: `t3_p${n}` } as unknown as import('@devvit/web/server').Post;
    };
    return { submit, calls };
  };

  it('creates today’s post with the motif name and remembers its day', async () => {
    const { submit, calls } = fakeSubmit();
    const r = await createDailyPost(req(), submit, 'LoomDaily', false);
    expect(calls[0]).toBe(`Loom #1 — ${today.name}`);
    expect(await redis.get(keys.postDay(r.postId))).toBe('1');
  });

  it('the cron never double-posts a day', async () => {
    const { submit, calls } = fakeSubmit();
    await createDailyPost(req(), submit, 'LoomDaily', false);
    const again = await createDailyPost(req(), submit, 'LoomDaily', false);
    expect(calls).toHaveLength(1);
    expect(again.created).toBe(false);
  });

  it('the mod menu can force a fresh post', async () => {
    const { submit, calls } = fakeSubmit();
    await createDailyPost(req(), submit, 'LoomDaily', false);
    await createDailyPost(req(), submit, 'LoomDaily', true);
    expect(calls).toHaveLength(2);
  });

  it('the monthly reveal names last month and runs once', async () => {
    const { submit, calls } = fakeSubmit();
    const jan1 = Date.UTC(2027, 0, 1, 0, 15);
    const r = await createRevealPost(req({ nowMs: jan1 }), submit, 'LoomDaily');
    await createRevealPost(req({ nowMs: jan1 }), submit, 'LoomDaily');
    expect(r.month).toBe('2026-12');
    expect(calls).toEqual(['The December blanket is finished']);
    expect(await redis.get(keys.postKind(r.postId))).toBe('reveal:2026-12');
  });
});

describe('warm-up (unranked)', () => {
  it('serves a gentle motif without its solution', () => {
    const w = getWarmup(req({ nowMs: DAY5 }));
    expect(w.motif.level).toBe('easy');
    expect(w.motif).not.toHaveProperty('solutionTieup');
    expect(w.par).toBeGreaterThanOrEqual(2);
  });

  it('never reads or writes Redis', async () => {
    const mem = memoryRedis();
    const before = JSON.stringify([...mem.dump()]);
    getWarmup({ motifs: MOTIFS, nowMs: DAY5 });
    expect(JSON.stringify([...mem.dump()])).toBe(before);
    // And it doesn't pin a motif for the day as a side effect.
    expect(await redis.get(keys.dayMotif(5))).toBeUndefined();
  });

  it('is never today’s motif on a gentle day', () => {
    const w = getWarmup(req({ nowMs: DAY1 }));
    expect(w.motif.id).not.toBe(today.id);
  });

  it('a warm-up answer can’t be stitched as today’s strip', async () => {
    await redis.set(keys.postDay('t3_sat'), '5');
    const w = MOTIFS.find((m) => m.id === getWarmup(req({ nowMs: DAY5 })).motif.id)!;
    await expectGameError(solve(req({ postId: 't3_sat', nowMs: DAY5 }), { ...answer(w), palette: 'red-cream' }), 400);
    expect(await redis.zCard(keys.dayBand(5))).toBe(0);
    expect(await redis.zCard(keys.userDays('t2_ann'))).toBe(0);
  });
});
