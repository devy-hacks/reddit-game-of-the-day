/**
 * Loom's game rules on the server. Pure functions of (redis, request, input) so
 * they can be tested without Devvit. Route handlers in ../routes adapt them.
 */
import type {
  Band,
  BlanketResponse,
  HintResponse,
  Progress,
  SolveResult,
  Strip,
  TodayResponse,
  VoteResponse,
  WarmupResponse,
} from '../../shared/api';
import { BAND_PAGE } from '../../shared/api';
import {
  LEVEL_LABEL,
  currentStreak,
  weekOf,
  daysInMonth,
  dayNumber,
  formatDay,
  levelForDay,
  monthKey,
  motifForDay,
} from '../../shared/calendar';
import { paletteById } from '../../shared/palettes';
import {

  findHint,
  isSolved,
  isValidThreadingGuess,
  isValidTieup,
  par,
  targetCloth,
  toPublicMotif,
} from '../../shared/weave';
import type { Motif, ThreadingGuess, Tieup } from '../../shared/weave';
import { keys } from './store';
import type { RedisLike } from './store';
import { candidatesFor, pinVotedMotif, voteCounts, votingOpen } from './vote';

/** Who is asking and when. Built from Devvit's context in the routes. */
export type Req = {
  redis: RedisLike;
  motifs: readonly Motif[];
  nowMs: number;
  postId: string | undefined;
  userId: string | undefined;
  username: string | undefined;
};

/** A user-facing failure. Routes turn it into a 4xx with this message. */
export class GameError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 404 | 409 = 400
  ) {
    super(message);
  }
}

export type StoredStrip = {
  username: string;
  palette: string;
  moves: number;
  hints: number;
  position: number;
  ts: number;
};

const MAX_MOVES = 9999;
const PROGRESS_TTL_S = 3 * 86_400;

function requireUser(req: Req): { userId: string; username: string } {
  if (!req.userId || !req.username) throw new GameError('Log in to weave.', 401);
  return { userId: req.userId, username: req.username };
}

/** The day a post belongs to. Never taken from the client. */
export async function dayForPost(req: Req): Promise<number> {
  if (req.postId) {
    const stored = await req.redis.get(keys.postDay(req.postId));
    const n = stored ? Number(stored) : NaN;
    if (Number.isInteger(n) && n >= 1) return n;
  }
  return dayNumber(req.nowMs);
}

/**
 * The motif for a day, pinned in Redis the first time so it never shifts.
 * Yesterday's vote is settled first, so whoever reads the day first (the cron,
 * a player, the blanket) always sees the subreddit's pick.
 */
export async function motifFor(req: Req, day: number): Promise<Motif> {
  const pinned = await req.redis.get(keys.dayMotif(day));
  const found = pinned ? req.motifs.find((m) => m.id === pinned) : undefined;
  if (found) return found;
  const voted = await pinVotedMotif(req, day);
  if (voted) return voted;
  const motif = motifForDay(day, req.motifs);
  await req.redis.set(keys.dayMotif(day), motif.id);
  return motif;
}

function parseStrip(raw: string | null | undefined): StoredStrip | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<StoredStrip>;
    if (typeof v.username !== 'string' || typeof v.palette !== 'string') return null;
    return {
      username: v.username,
      palette: v.palette,
      moves: Number(v.moves) || 0,
      hints: Number(v.hints) || 0,
      position: Number(v.position) || 0,
      ts: Number(v.ts) || 0,
    };
  } catch {
    return null;
  }
}

async function daysWoven(req: Req, userId: string): Promise<number[]> {
  const rows = await req.redis.zRange(keys.userDays(userId), 0, -1, { by: 'rank' });
  return rows.map((r) => Number(r.member)).filter((n) => Number.isInteger(n));
}

async function resultFor(
  req: Req,
  day: number,
  motif: Motif,
  strip: StoredStrip,
  userId: string,
  alreadySolved: boolean
): Promise<SolveResult> {
  const [bandSize, days, joined] = await Promise.all([
    req.redis.zCard(keys.dayBand(day)),
    daysWoven(req, userId),
    req.redis.get(keys.userJoined(userId)),
  ]);
  return {
    day,
    motifName: motif.name,
    moves: strip.moves,
    par: par(motif),
    hints: strip.hints,
    palette: strip.palette,
    position: strip.position,
    bandSize,
    daysWoven: days.length,
    streak: currentStreak(days, dayNumber(req.nowMs)),
    alreadySolved,
    flair: null,
    week: weekOf(day, days),
    tomorrowLabel: LEVEL_LABEL[levelForDay(day + 1)],
    joined: joined === '1',
  };
}

function parseProgress(raw: string | undefined, motif: Motif): Progress | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Progress>;
    if (!isValidTieup(v.tieup, motif.treadles, motif.shafts)) return null;
    const guess = isValidThreadingGuess(v.threadingGuess, motif.size.cols, motif.shafts)
      ? v.threadingGuess
      : motif.threading.map(() => null);
    return { tieup: v.tieup, threadingGuess: guess, moves: Math.max(0, Number(v.moves) || 0) };
  } catch {
    return null;
  }
}

export async function getToday(req: Req): Promise<TodayResponse> {
  const day = await dayForPost(req);
  const motif = await motifFor(req, day);
  const [bandSize, doneRaw, progressRaw, hintsRaw, picked] = await Promise.all([
    req.redis.zCard(keys.dayBand(day)),
    req.userId ? req.redis.hGet(keys.dayDone(day), req.userId) : Promise.resolve(undefined),
    req.userId ? req.redis.get(keys.userProgress(req.userId, day)) : Promise.resolve(undefined),
    req.userId ? req.redis.hGet(keys.dayHints(day), req.userId) : Promise.resolve(undefined),
    req.redis.get(keys.dayPicked(day)),
  ]);
  const strip = parseStrip(doneRaw);
  const result =
    strip && req.userId ? await resultFor(req, day, motif, strip, req.userId, true) : null;
  const streak = result
    ? result.streak
    : req.userId
      ? currentStreak(await daysWoven(req, req.userId), dayNumber(req.nowMs))
      : 0;
  return {
    status: 'ok',
    kind: 'daily',
    day,
    level: motif.level,
    levelLabel: LEVEL_LABEL[motif.level],
    dateLabel: formatDay(day),
    motif: toPublicMotif(motif),
    par: par(motif),
    progress: result ? null : parseProgress(progressRaw, motif),
    result,
    bandSize,
    hints: Number(hintsRaw) || 0,
    loggedIn: Boolean(req.userId),
    streak,
    chosenByVote: Boolean(picked),
  };
}

type Attempt = { tieup: Tieup; guess: ThreadingGuess | undefined };

function readAttempt(body: unknown, motif: Motif): Attempt {
  if (typeof body !== 'object' || body === null) throw new GameError('Expected a JSON body.');
  const { tieup, threadingGuess } = body as { tieup?: unknown; threadingGuess?: unknown };
  if (!isValidTieup(tieup, motif.treadles, motif.shafts)) {
    throw new GameError(`tieup must be a ${motif.treadles}×${motif.shafts} grid of booleans.`);
  }
  if (threadingGuess !== undefined && !isValidThreadingGuess(threadingGuess, motif.size.cols, motif.shafts)) {
    throw new GameError(`threadingGuess must list ${motif.size.cols} shafts or nulls.`);
  }
  return { tieup, guess: threadingGuess };
}

function readMoves(body: unknown): number {
  const moves = (body as { moves?: unknown }).moves;
  if (typeof moves !== 'number' || !Number.isInteger(moves) || moves < 0 || moves > MAX_MOVES) {
    throw new GameError('moves must be a whole number.');
  }
  return moves;
}

export async function saveProgress(req: Req, body: unknown): Promise<{ status: 'ok' }> {
  const { userId } = requireUser(req);
  const day = await dayForPost(req);
  const motif = await motifFor(req, day);
  const { tieup, guess } = readAttempt(body, motif);
  const moves = readMoves(body);
  const progress: Progress = {
    tieup,
    threadingGuess: guess ?? motif.threading.map(() => null),
    moves,
  };
  const key = keys.userProgress(userId, day);
  await req.redis.set(key, JSON.stringify(progress));
  await req.redis.expire(key, PROGRESS_TTL_S);
  return { status: 'ok' };
}

export async function getHint(req: Req, body: unknown): Promise<HintResponse> {
  const { userId } = requireUser(req);
  const day = await dayForPost(req);
  const motif = await motifFor(req, day);
  const { tieup, guess } = readAttempt(body, motif);
  const hint = findHint(motif, tieup, guess);
  const already = await req.redis.hGet(keys.dayDone(day), userId);
  // Hints after solving, or when nothing is wrong, are free.
  const hints =
    hint.kind === 'none' || already
      ? Number(await req.redis.hGet(keys.dayHints(day), userId)) || 0
      : await req.redis.hIncrBy(keys.dayHints(day), userId, 1);
  return { status: 'ok', hint, hints };
}

/**
 * Verify and store a finished strip. Idempotent: HSETNX on the day's done-hash
 * means a double tap (or a replay) can never add a second strip.
 */
export async function solve(req: Req, body: unknown): Promise<SolveResult> {
  const { userId, username } = requireUser(req);
  const day = await dayForPost(req);
  const motif = await motifFor(req, day);

  const existing = parseStrip(await req.redis.hGet(keys.dayDone(day), userId));
  if (existing) return resultFor(req, day, motif, existing, userId, true);

  const { tieup, guess } = readAttempt(body, motif);
  const moves = readMoves(body);
  const paletteId = (body as { palette?: unknown }).palette;
  if (typeof paletteId !== 'string' || !paletteById(paletteId)) throw new GameError('Pick a colourway.');
  if (!isSolved(motif, tieup, guess)) throw new GameError("That cloth doesn't match the pattern yet.", 409);

  const hints = Number(await req.redis.hGet(keys.dayHints(day), userId)) || 0;
  const strip: StoredStrip = {
    username,
    palette: paletteId,
    // You can't beat par; clamp so a hand-crafted request can't claim to.
    moves: Math.max(par(motif), moves),
    hints,
    position: 0,
    ts: req.nowMs,
  };

  const claimed = await req.redis.hSetNX(keys.dayDone(day), userId, JSON.stringify(strip));
  if (claimed === 0) {
    const winner = parseStrip(await req.redis.hGet(keys.dayDone(day), userId));
    if (winner) return resultFor(req, day, motif, winner, userId, true);
    throw new GameError('Already woven today.', 409);
  }

  strip.position = await req.redis.incrBy(keys.dayCount(day), 1);
  await Promise.all([
    req.redis.hSet(keys.dayDone(day), { [userId]: JSON.stringify(strip) }),
    req.redis.zAdd(keys.dayBand(day), { member: userId, score: strip.position }),
    req.redis.zAdd(keys.userDays(userId), { member: String(day), score: day }),
    req.redis.zAdd(keys.blanketDays(monthKey(day)), { member: String(day), score: day }),
    req.redis.del(keys.userProgress(userId, day)),
  ]);
  return resultFor(req, day, motif, strip, userId, false);
}

/**
 * A gentle motif to warm up on. Pure: it reads and writes nothing in Redis, so
 * a warm-up can never leave a strip, a streak, a hint or a pinned day behind.
 * The client checks the cloth itself (the target is public); nothing is sent back.
 */
export function getWarmup(req: Pick<Req, 'motifs' | 'nowMs'>): WarmupResponse {
  const day = dayNumber(req.nowMs);
  const todays = levelForDay(day) === 'easy' ? motifForDay(day, req.motifs).id : null;
  const pool = req.motifs
    .filter((m) => m.level === 'easy' && m.id !== todays)
    .sort((a, b) => a.id.localeCompare(b.id));
  const motif = pool[Math.abs(day) % pool.length];
  if (!motif) throw new GameError('No warm-up today.', 404);
  return { status: 'ok', motif: toPublicMotif(motif), par: par(motif), levelLabel: LEVEL_LABEL.easy };
}

/** Tomorrow's ballot and the votes so far. Shows target cloths only, never a tie-up. */
export async function getVote(req: Req): Promise<VoteResponse> {
  const day = await dayForPost(req);
  const ballot = await candidatesFor(req, day);
  const ids = ballot.map((m) => m.id);
  const [counts, open, mine] = await Promise.all([
    voteCounts(req, day, ids),
    votingOpen(req, day),
    req.userId ? req.redis.hGet(keys.dayVoters(day), req.userId) : Promise.resolve(undefined),
  ]);
  return {
    status: 'ok',
    day,
    open,
    candidates: ballot.map((m) => ({ id: m.id, name: m.name, target: targetCloth(m) })),
    counts: Object.fromEntries(ids.map((id, i) => [id, counts[i] ?? 0])),
    total: counts.reduce((a, b) => a + b, 0),
    myVote: mine && ids.includes(mine) ? mine : null,
  };
}

/**
 * One vote per weaver, and only after weaving today. A repeat vote is a no-op
 * (HSETNX on the voters hash), so double taps can't count twice.
 */
export async function castVote(req: Req, body: unknown): Promise<VoteResponse> {
  const { userId } = requireUser(req);
  const motifId = typeof body === 'object' && body !== null ? (body as { motifId?: unknown }).motifId : undefined;
  if (typeof motifId !== 'string') throw new GameError('Pick one of the three patterns.');
  const day = await dayForPost(req);
  if (!(await req.redis.hGet(keys.dayDone(day), userId))) {
    throw new GameError('Weave today’s pattern first, then pick tomorrow’s.', 409);
  }
  const ballot = await candidatesFor(req, day);
  if (!ballot.some((m) => m.id === motifId)) throw new GameError('That pattern isn’t on tomorrow’s ballot.');
  if (!(await votingOpen(req, day))) throw new GameError('Voting has closed. Tomorrow’s pattern is set.', 409);
  if (await req.redis.hSetNX(keys.dayVoters(day), userId, motifId)) {
    await req.redis.hIncrBy(keys.dayVotes(day), motifId, 1);
  }
  return getVote(req);
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** One month of the shared blanket: a band per day, strips in completion order. */
export async function getBlanket(
  req: Req,
  monthParam: string | undefined,
  offsetParam: string | undefined
): Promise<BlanketResponse> {
  const today = dayNumber(req.nowMs);
  const month = monthParam && MONTH_RE.test(monthParam) ? monthParam : monthKey(await dayForPost(req));
  const offset = Math.max(0, Math.min(100_000, Number(offsetParam) || 0));
  const valid = new Set(daysInMonth(month));
  const rows = await req.redis.zRange(keys.blanketDays(month), 0, -1, { by: 'rank' });
  const days = rows.map((r) => Number(r.member)).filter((d) => valid.has(d) && d <= today);
  // Today's band is always shown (even empty) when we're in this month, so the
  // first weaver sees where their strip will go.
  if (valid.has(today) && !days.includes(today) && monthKey(today) === month) days.push(today);
  days.sort((a, b) => a - b);

  const bands: Band[] = await Promise.all(
    days.map(async (day) => {
      const motif = await motifFor(req, day);
      const [count, members] = await Promise.all([
        req.redis.zCard(keys.dayBand(day)),
        req.redis.zRange(keys.dayBand(day), offset, offset + BAND_PAGE - 1, { by: 'rank' }),
      ]);
      const ids = members.map((m) => m.member);
      const raws = ids.length ? await req.redis.hMGet(keys.dayDone(day), ids) : [];
      const strips: Strip[] = [];
      raws.forEach((raw, i) => {
        const s = parseStrip(raw);
        if (!s) return;
        strips.push({
          username: s.username,
          palette: s.palette,
          moves: s.moves,
          hints: s.hints,
          mine: ids[i] === req.userId,
        });
      });
      return {
        day,
        dateLabel: formatDay(day),
        motifName: motif.name,
        cloth: targetCloth(motif),
        count,
        strips,
      };
    })
  );
  return { status: 'ok', month, monthLabel: monthLabel(month), today, bands };
}

/** The finished strip, for sharing. */
export async function getStrip(req: Req): Promise<{ day: number; motif: Motif; strip: StoredStrip }> {
  const { userId } = requireUser(req);
  const day = await dayForPost(req);
  const motif = await motifFor(req, day);
  const strip = parseStrip(await req.redis.hGet(keys.dayDone(day), userId));
  if (!strip) throw new GameError('Finish today’s weave first.', 409);
  return { day, motif, strip };
}

/** Flair milestones: 3 strips → "Weaver · N strips", 7 → "Master weaver". */
export function flairFor(stripCount: number): string | null {
  if (stripCount >= 7) return 'Master weaver';
  if (stripCount >= 3) return `Weaver · ${stripCount} strips`;
  return null;
}

