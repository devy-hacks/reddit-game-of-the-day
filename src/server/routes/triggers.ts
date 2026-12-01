import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { context, reddit, redis } from '@devvit/web/server';
import { MOTIFS } from '../../shared/motifs';
import { createDailyPost } from '../core/posts';

export const triggers = new Hono();

/** On install, post today's Loom straight away so the sub isn't empty until midnight. */
triggers.post('/on-app-install', async (c) => {
  try {
    const { postId } = await createDailyPost(
      { redis, motifs: MOTIFS, nowMs: Date.now(), postId: undefined, userId: undefined, username: undefined },
      (opts) => reddit.submitCustomPost(opts),
      context.subredditName,
      false
    );
    return c.json<TriggerResponse>({ status: 'success', message: `Loom post ${postId} ready` });
  } catch (error) {
    console.error('install post failed', error);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
});
