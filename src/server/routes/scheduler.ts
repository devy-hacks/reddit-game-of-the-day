import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { MOTIFS } from '../../shared/motifs';
import { createDailyPost, createRevealPost } from '../core/posts';
import type { Req } from '../core/game';

export const scheduler = new Hono();

function cronReq(): Req {
  return { redis, motifs: MOTIFS, nowMs: Date.now(), postId: undefined, userId: undefined, username: undefined };
}

const submit = (opts: Parameters<typeof reddit.submitCustomPost>[0]) => reddit.submitCustomPost(opts);

/** Cron 00:05 UTC: today's Loom. Skips if the day already has a post. */
scheduler.post('/daily-post', async (c) => {
  try {
    const res = await createDailyPost(cronReq(), submit, context.subredditName, false);
    return c.json({ status: 'ok', ...res });
  } catch (error) {
    console.error('daily-post failed', error);
    return c.json({ status: 'error' }, 500);
  }
});

/** Cron on the 1st: last month's finished blanket. */
scheduler.post('/monthly-reveal', async (c) => {
  try {
    const res = await createRevealPost(cronReq(), submit, context.subredditName);
    return c.json({ status: 'ok', ...res });
  } catch (error) {
    console.error('monthly-reveal failed', error);
    return c.json({ status: 'error' }, 500);
  }
});
