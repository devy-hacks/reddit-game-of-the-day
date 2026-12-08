import { beforeEach, describe, expect, it } from 'vitest';
import { MOTIFS } from '../../shared/motifs';
import { EPOCH_MS, levelForDay, motifForDay } from '../../shared/calendar';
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
  getVote,
  castVote,
  motifFor,
  saveProgress,
  solve,
} from './game';
import type { Req } from './game';
import { createDailyPost, createRevealPost } from './posts';
import { keys } from './store';
import type { RedisLike } from './store';
import { RECENT_DAYS, pickCandidates, pinVotedMotif } from './vote';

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

describe('pick tomorrow’s pattern (vote)', () => {
  const DAY2 = EPOCH_MS + 86_400_000 + 3_600_000; // Wed 2 Dec, 01:00 UTC
  const rotation2 = motifForDay(2, MOTIFS);
  const fakeSubmit = () => {
    const titles: string[] = [];
    const submit = async (o: { title: string }) => {
      titles.push(o.title);
      return { id: `t3_post${titles.length}` } as unknown as import('@devvit/web/server').Post;
    };
    return { submit, titles };
  };

  async function weave(userId: string, username: string) {
    await solve(req({ userId, username }), { ...answer(today), palette: 'red-cream' });
  }
  async function vote(userId: string, motifId: string) {
    return castVote(req({ userId, username: userId.slice(3) }), { motifId });
  }
  async function ballot() {
    return (await getVote(req())).candidates.map((c) => c.id);
  }

  it('offers three of tomorrow’s level, always including the rotation’s pick', async () => {
    const ids = await ballot();
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toContain(rotation2.id);
    for (const id of ids) expect(MOTIFS.find((m) => m.id === id)!.level).toBe(levelForDay(2));
  });

  it('the ballot is deterministic and stored, so it never shifts', async () => {
    const first = await ballot();
    expect(await redis.get(keys.dayCandidates(1))).toBe(JSON.stringify(first));
    const fresh = memoryRedis();
    await fresh.set(keys.postDay('t3_abc'), '1');
    expect((await getVote(req({ redis: fresh }))).candidates.map((c) => c.id)).toEqual(first);
  });

  it('skips anything shown in the last 7 days (except the rotation’s own pick)', () => {
    const pool = MOTIFS.filter((m) => m.level === levelForDay(9));
    const recent = new Set(pool.slice(0, 5).map((m) => m.id));
    const ids = pickCandidates(9, MOTIFS, recent);
    const rotation = motifForDay(9, MOTIFS).id;
    expect(ids[0]).toBe(rotation);
    for (const id of ids.slice(1)) expect(recent.has(id)).toBe(false);
    expect(RECENT_DAYS).toBe(7);
  });

  it('a motif pinned in the last week stays off the ballot', async () => {
    const level = levelForDay(9);
    const other = MOTIFS.find((m) => m.level === level && m.id !== motifForDay(9, MOTIFS).id)!;
    // Day 3 (within 7 days of day 9) was pinned to `other` by an earlier vote.
    await redis.set(keys.dayMotif(3), other.id);
    await redis.set(keys.postDay('t3_d8'), '8');
    const res = await getVote(req({ postId: 't3_d8', nowMs: EPOCH_MS + 7 * 86_400_000 }));
    expect(res.candidates.map((c) => c.id)).not.toContain(other.id);
  });

  it('sends target cloths only, never a tie-up or threading', async () => {
    const res = await getVote(req());
    for (const c of res.candidates) expect(Object.keys(c).sort()).toEqual(['id', 'name', 'target']);
    expect(JSON.stringify(res)).not.toMatch(/solutionTieup|threading|tieup/i);
  });

  it('voting before weaving today is rejected', async () => {
    const [id] = await ballot();
    await expectGameError(vote('t2_ann', id!), 409, /Weave today/);
    expect(await redis.hGet(keys.dayVotes(1), id!)).toBeUndefined();
  });

  it('logged-out players can’t vote', async () => {
    const [id] = await ballot();
    await expectGameError(castVote(req({ userId: undefined, username: undefined }), { motifId: id }), 401);
  });

  it('an unknown or malformed id is rejected', async () => {
    await weave('t2_ann', 'ann');
    const offBallot = MOTIFS.find((m) => m.level !== levelForDay(2))!;
    await expectGameError(vote('t2_ann', offBallot.id), 400, /ballot/);
    await expectGameError(vote('t2_ann', 'm-999'), 400);
    await expectGameError(castVote(req(), { motifId: 42 }), 400);
    await expectGameError(castVote(req(), null), 400);
  });

  it('one vote per weaver: a second vote changes nothing', async () => {
    await weave('t2_ann', 'ann');
    const [a, b] = await ballot();
    const first = await vote('t2_ann', a!);
    const second = await vote('t2_ann', b!);
    expect(first.myVote).toBe(a);
    expect(second.myVote).toBe(a);
    expect(second.total).toBe(1);
    expect(second.counts[b!]).toBe(0);
  });

  it('counts are shared live between weavers', async () => {
    await weave('t2_ann', 'ann');
    await weave('t2_bo', 'bo');
    const [a] = await ballot();
    await vote('t2_ann', a!);
    const res = await vote('t2_bo', a!);
    expect(res.counts[a!]).toBe(2);
    expect(res.total).toBe(2);
  });

  it('voting closes once tomorrow’s pattern is set, and on old posts', async () => {
    await weave('t2_ann', 'ann');
    const [a] = await ballot();
    await redis.set(keys.dayMotif(2), rotation2.id);
    expect((await getVote(req())).open).toBe(false);
    await expectGameError(vote('t2_ann', a!), 409, /closed/);
    await redis.del(keys.dayMotif(2));
    await expectGameError(castVote(req({ nowMs: DAY2 }), { motifId: a }), 409, /closed/);
  });

  it('no votes means no pin: the rotation decides', async () => {
    await ballot();
    expect(await pinVotedMotif(req({ nowMs: DAY2 }), 2)).toBeNull();
    expect(await redis.get(keys.dayMotif(2))).toBeUndefined();
    const { submit, titles } = fakeSubmit();
    await createDailyPost(req({ nowMs: DAY2 }), submit, 'LoomDaily', false);
    expect(titles[0]).toBe(`Loom #2 — ${rotation2.name}`);
  });

  it('a tie falls back to the rotation, with no credit', async () => {
    await weave('t2_ann', 'ann');
    await weave('t2_bo', 'bo');
    const others = (await ballot()).filter((id) => id !== rotation2.id);
    await vote('t2_ann', others[0]!);
    await vote('t2_bo', others[1]!);
    expect(await pinVotedMotif(req({ nowMs: DAY2 }), 2)).toBeNull();
    expect((await motifFor(req({ nowMs: DAY2 }), 2)).id).toBe(rotation2.id);
    expect(await redis.get(keys.dayPicked(2))).toBeUndefined();
  });

  it('the scheduler pins the winner before it reads the day’s motif, and credits the sub', async () => {
    await weave('t2_ann', 'ann');
    const winnerId = (await ballot()).find((id) => id !== rotation2.id)!;
    await vote('t2_ann', winnerId);
    const winner = MOTIFS.find((m) => m.id === winnerId)!;
    const { submit, titles } = fakeSubmit();
    const r = await createDailyPost(req({ nowMs: DAY2 }), submit, 'LoomDaily', false);
    expect(titles[0]).toBe(`Loom #2 — ${winner.name} (picked by r/LoomDaily)`);
    expect(await redis.get(keys.dayMotif(2))).toBe(winnerId);
    const t = await getToday(req({ postId: r.postId, nowMs: DAY2 }));
    expect(t.motif.id).toBe(winnerId);
    expect(t.chosenByVote).toBe(true);
  });

  it('even if a player reads the day before the cron, they get the winner', async () => {
    await weave('t2_ann', 'ann');
    const winnerId = (await ballot()).find((id) => id !== rotation2.id)!;
    await vote('t2_ann', winnerId);
    expect((await motifFor(req({ nowMs: DAY2 }), 2)).id).toBe(winnerId);
  });

  it('a day that is already pinned is never overridden by votes', async () => {
    await weave('t2_ann', 'ann');
    const winnerId = (await ballot()).find((id) => id !== rotation2.id)!;
    await vote('t2_ann', winnerId);
    await redis.set(keys.dayMotif(2), rotation2.id);
    expect(await pinVotedMotif(req({ nowMs: DAY2 }), 2)).toBeNull();
    expect((await motifFor(req({ nowMs: DAY2 }), 2)).id).toBe(rotation2.id);
  });

  it('the rotation’s own pick can win too, and is credited', async () => {
    await weave('t2_ann', 'ann');
    await vote('t2_ann', rotation2.id);
    const { submit, titles } = fakeSubmit();
    await createDailyPost(req({ nowMs: DAY2 }), submit, 'LoomDaily', false);
    expect(titles[0]).toBe(`Loom #2 — ${rotation2.name} (picked by r/LoomDaily)`);
  });

  it('today’s card says when the motif wasn’t chosen by vote', async () => {
    expect((await getToday(req())).chosenByVote).toBe(false);
  });
});

describe('coming back tomorrow', () => {
  const D = 86_400_000;
  async function weaveOn(day: number) {
    const postId = `t3_day${day}`;
    await redis.set(keys.postDay(postId), String(day));
    const m = motifForDay(day, MOTIFS);
    return solve(req({ postId, nowMs: DAY1 + (day - 1) * D }), { ...answer(m), palette: 'ochre-indigo' });
  }

  it('the result carries this week, the streak and tomorrow’s level', async () => {
    await weaveOn(6);
    await weaveOn(7);
    const r = await weaveOn(8); // Tue 8 Dec
    expect(r.streak).toBe(3);
    expect(r.week.map((w) => w.day)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(r.week.filter((w) => w.woven).map((w) => w.day)).toEqual([7, 8]);
    expect(r.tomorrowLabel).toBe('Steady'); // Wed is medium
    expect(r.joined).toBe(false);
  });

  it('today shows a returning weaver their streak before they play', async () => {
    await weaveOn(6);
    await weaveOn(7);
    await redis.set(keys.postDay('t3_day8'), '8');
    const t = await getToday(req({ postId: 't3_day8', nowMs: DAY1 + 7 * D }));
    expect(t.result).toBeNull();
    expect(t.streak).toBe(2);
  });

  it('a missed day resets the streak quietly, and logged-out readers get 0', async () => {
    await weaveOn(5);
    await redis.set(keys.postDay('t3_day8'), '8');
    expect((await getToday(req({ postId: 't3_day8', nowMs: DAY1 + 7 * D }))).streak).toBe(0);
    expect((await getToday(req({ postId: 't3_day8', userId: undefined, username: undefined }))).streak).toBe(0);
  });

  it('remembers that a weaver joined the subreddit', async () => {
    await redis.set(keys.userJoined('t2_ann'), '1');
    expect((await weaveOn(8)).joined).toBe(true);
  });
});
