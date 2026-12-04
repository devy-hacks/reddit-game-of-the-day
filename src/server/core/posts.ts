import type { Post } from '@devvit/web/server';
import { dayNumber, formatDay, monthKey } from '../../shared/calendar';
import { par } from '../../shared/weave';
import { monthLabel, motifFor } from './game';
import type { Req } from './game';
import { keys } from './store';
import { pinVotedMotif } from './vote';

type Submit = (opts: {
  title: string;
  subredditName: string;
  entry: string;
  textFallback: { text: string };
}) => Promise<Post>;

/**
 * Create today's "Loom #N — <motif>" post and remember which day it is.
 * With `force` false (the cron), a day that already has a post is skipped.
 */
export async function createDailyPost(
  req: Req,
  submit: Submit,
  subredditName: string,
  force: boolean
): Promise<{ postId: string; created: boolean; day: number }> {
  const day = dayNumber(req.nowMs);
  const existing = await req.redis.hGet(keys.dailyPosts, String(day));
  if (existing && !force) return { postId: existing, created: false, day };

  // Settle yesterday's vote before anything reads today's motif.
  await pinVotedMotif(req, day);
  const motif = await motifFor(req, day);
  const picked = Boolean(await req.redis.get(keys.dayPicked(day)));
  const post = await submit({
    title: `Loom #${day} — ${motif.name}${picked ? ` (picked by r/${subredditName})` : ''}`,
    subredditName,
    entry: 'default',
    textFallback: {
      text: `Loom #${day} (${formatDay(day)}): today's pattern is "${motif.name}", par ${par(motif)}. Open this post in the Reddit app or new Reddit to weave it.`,
    },
  });
  await Promise.all([
    req.redis.set(keys.postDay(post.id), String(day)),
    req.redis.set(keys.postKind(post.id), 'daily'),
    req.redis.hSet(keys.dailyPosts, { [String(day)]: post.id }),
  ]);
  return { postId: post.id, created: true, day };
}

/** On the 1st: "The November blanket is finished". Runs once per month. */
export async function createRevealPost(
  req: Req,
  submit: Submit,
  subredditName: string
): Promise<{ postId: string; created: boolean; month: string }> {
  const month = monthKey(dayNumber(req.nowMs) - 1);
  const existing = await req.redis.hGet(keys.revealPosts, month);
  if (existing) return { postId: existing, created: false, month };
  const label = monthLabel(month).split(' ')[0] ?? month;
  const post = await submit({
    title: `The ${label} blanket is finished`,
    subredditName,
    entry: 'default',
    textFallback: { text: `Every strip woven in ${label}, stitched into one blanket.` },
  });
  await Promise.all([
    req.redis.set(keys.postKind(post.id), `reveal:${month}`),
    req.redis.hSet(keys.revealPosts, { [month]: post.id }),
  ]);
  return { postId: post.id, created: true, month };
}
