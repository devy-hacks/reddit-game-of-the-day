/**
 * "Pick tomorrow's pattern": after weaving day d, players choose between three
 * motifs for day d+1. The winner is pinned as d+1's motif before anything else
 * reads that day. Pure functions of Redis so they test without Devvit.
 */
import { dayNumber, levelForDay, motifForDay } from '../../shared/calendar';
import type { Motif } from '../../shared/weave';
import { keys } from './store';
import type { RedisLike } from './store';

type Ctx = { redis: RedisLike; motifs: readonly Motif[]; nowMs: number };

/** How many patterns are on the ballot. */
export const VOTE_CHOICES = 3;
/** A motif shown in this many recent days can't be a candidate. */
export const RECENT_DAYS = 7;

/**
 * The ballot for `nextDay`: the motif the rotation would pick, plus up to two
 * others from the same level's pool, chosen deterministically and skipping
 * anything in `recent`.
 */
export function pickCandidates(nextDay: number, motifs: readonly Motif[], recent: ReadonlySet<string>): string[] {
  const rotation = motifForDay(nextDay, motifs);
  const pool = motifs
    .filter((m) => m.level === rotation.level && m.id !== rotation.id && !recent.has(m.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const ids = [rotation.id];
  const start = pool.length ? (nextDay * 7) % pool.length : 0;
  for (let i = 0; i < Math.min(VOTE_CHOICES - 1, pool.length); i++) {
    ids.push(pool[(start + i) % pool.length]!.id);
  }
  return ids;
}

/** Motifs shown on days `day-6 … day`: the pinned one where there is one, else the rotation's. */
async function recentMotifIds(ctx: Ctx, day: number): Promise<Set<string>> {
  const days: number[] = [];
  for (let d = Math.max(1, day - RECENT_DAYS + 1); d <= day; d++) days.push(d);
  const pinned = await Promise.all(days.map((d) => ctx.redis.get(keys.dayMotif(d))));
  return new Set(days.map((d, i) => pinned[i] ?? motifForDay(d, ctx.motifs).id));
}

function parseIds(raw: string | undefined, motifs: readonly Motif[]): Motif[] | null {
  if (!raw) return null;
  try {
    const ids = JSON.parse(raw) as unknown;
    if (!Array.isArray(ids) || ids.length === 0) return null;
    const found = ids.map((id) => motifs.find((m) => m.id === id));
    return found.every((m): m is Motif => m !== undefined) ? found : null;
  } catch {
    return null;
  }
}

/** Tomorrow's ballot, voted on during `day`. Stored the first time it's asked for, so it never shifts. */
export async function candidatesFor(ctx: Ctx, day: number): Promise<Motif[]> {
  const stored = parseIds(await ctx.redis.get(keys.dayCandidates(day)), ctx.motifs);
  if (stored) return stored;
  const ids = pickCandidates(day + 1, ctx.motifs, await recentMotifIds(ctx, day));
  await ctx.redis.set(keys.dayCandidates(day), JSON.stringify(ids));
  return ids.map((id) => ctx.motifs.find((m) => m.id === id)!);
}

/** Votes are open on the day itself, until tomorrow's motif is set. */
export async function votingOpen(ctx: Ctx, day: number): Promise<boolean> {
  if (day !== dayNumber(ctx.nowMs)) return false;
  return !(await ctx.redis.get(keys.dayMotif(day + 1)));
}

export async function voteCounts(ctx: Ctx, day: number, ids: string[]): Promise<number[]> {
  const raw = await ctx.redis.hMGet(keys.dayVotes(day), ids);
  return raw.map((v) => Math.max(0, Number(v) || 0));
}

/**
 * Settle yesterday's vote for `day`. A clear winner with at least one vote is
 * pinned as the day's motif and credited to the subreddit. A tie, or no votes,
 * pins nothing: the normal rotation decides. Never overrides a pinned day.
 */
export async function pinVotedMotif(ctx: Ctx, day: number): Promise<Motif | null> {
  if (day < 2) return null;
  if (await ctx.redis.get(keys.dayMotif(day))) return null;
  const ballot = parseIds(await ctx.redis.get(keys.dayCandidates(day - 1)), ctx.motifs);
  if (!ballot) return null;
  const level = levelForDay(day);
  const valid = ballot.filter((m) => m.level === level);
  if (valid.length === 0) return null;
  const counts = await voteCounts(ctx, day - 1, valid.map((m) => m.id));
  const top = Math.max(...counts);
  if (top < 1) return null;
  const leaders = valid.filter((_, i) => counts[i] === top);
  if (leaders.length !== 1) return null;
  const winner = leaders[0]!;
  await ctx.redis.set(keys.dayMotif(day), winner.id);
  await ctx.redis.set(keys.dayPicked(day), String(counts.reduce((a, b) => a + b, 0)));
  return winner;
}
