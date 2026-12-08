import type { Level, Motif } from './weave';

/** Loom #1 is 1 Dec 2026 (UTC). Days roll over at 00:00 UTC. */
export const EPOCH_MS = Date.UTC(2026, 11, 1);
const DAY_MS = 86_400_000;

export function dayNumber(nowMs: number): number {
  return Math.floor((nowMs - EPOCH_MS) / DAY_MS) + 1;
}

export function dateForDay(day: number): Date {
  return new Date(EPOCH_MS + (day - 1) * DAY_MS);
}

/** "2026-12" — one blanket per month. */
export function monthKey(day: number): string {
  const d = dateForDay(day);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Every day number that falls inside a month key. */
export function daysInMonth(month: string): number[] {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return [];
  const year = Number(m[1]);
  const mon = Number(m[2]) - 1;
  if (mon < 0 || mon > 11) return [];
  const first = dayNumber(Date.UTC(year, mon, 1));
  const last = dayNumber(Date.UTC(year, mon + 1, 1)) - 1;
  const days: number[] = [];
  for (let d = Math.max(1, first); d <= last; d++) days.push(d);
  return days;
}

export function formatDay(day: number): string {
  return dateForDay(day).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Difficulty ramps through the week: gentle Monday, master weave at the weekend. */
export function levelForDay(day: number): Level {
  const weekday = dateForDay(day).getUTCDay(); // 0 = Sunday
  switch (weekday) {
    case 1:
    case 2:
      return 'easy';
    case 3:
    case 4:
      return 'medium';
    case 5:
      return 'hard';
    default:
      return 'master';
  }
}

export const LEVEL_LABEL: Record<Level, string> = {
  easy: 'Gentle',
  medium: 'Steady',
  hard: 'Bold',
  master: 'Master weave',
};

/**
 * Deterministic pick: walk the motifs of today's level in id order, one per
 * day of that level since Loom #1. Wraps round when we run out.
 */
export function motifForDay(day: number, motifs: readonly Motif[]): Motif {
  const level = levelForDay(day);
  const pool = motifs.filter((m) => m.level === level).sort((a, b) => a.id.localeCompare(b.id));
  if (pool.length === 0) throw new Error(`No motifs for level ${level}`);
  let seen = 0;
  for (let d = 1; d < day; d++) if (levelForDay(d) === level) seen++;
  return pool[seen % pool.length]!;
}

/** Longest run of consecutive days ending at `today` (or yesterday, so it isn't lost before you play). */
export function currentStreak(days: readonly number[], today: number): number {
  const set = new Set(days);
  let start = set.has(today) ? today : today - 1;
  let n = 0;
  while (set.has(start)) {
    n++;
    start--;
  }
  return n;
}

/** One pip of the "your week" row on the result card. */
export type WeekDay = { day: number; level: Level; woven: boolean };

/**
 * Monday to Sunday of the week holding `today`, following the difficulty ramp
 * (Gentle → Master weave), each marked woven or not. Days before Loom #1 are
 * left out, so the first week is short.
 */
export function weekOf(today: number, woven: readonly number[]): WeekDay[] {
  const set = new Set(woven);
  const weekday = dateForDay(today).getUTCDay(); // 0 = Sunday
  const monday = today - ((weekday + 6) % 7);
  const out: WeekDay[] = [];
  for (let d = monday; d < monday + 7; d++) {
    if (d < 1) continue;
    out.push({ day: d, level: levelForDay(d), woven: set.has(d) });
  }
  return out;
}

/** Milliseconds until the next 00:00 UTC, when a new pattern arrives. */
export function msUntilNextDay(nowMs: number): number {
  return DAY_MS - ((nowMs - EPOCH_MS) % DAY_MS);
}
