import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit, redis } from '@devvit/web/server';
import { MOTIFS } from '../../shared/motifs';
import { createDailyPost, createRevealPost } from '../core/posts';
import type { Req } from '../core/game';

export const menu = new Hono();

function modReq(): Req {
  return { redis, motifs: MOTIFS, nowMs: Date.now(), postId: undefined, userId: undefined, username: undefined };
}

const submit = (opts: Parameters<typeof reddit.submitCustomPost>[0]) => reddit.submitCustomPost(opts);

menu.post('/post-now', async (c) => {
  try {
    const { postId } = await createDailyPost(modReq(), submit, context.subredditName, true);
    return c.json<UiResponse>({
      showToast: "Today's Loom is up",
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`,
    });
  } catch (error) {
    console.error('post-now failed', error);
    return c.json<UiResponse>({ showToast: "Couldn't post today's Loom. Try again." }, 400);
  }
});

menu.post('/reveal-now', async (c) => {
  try {
    const { postId, created } = await createRevealPost(modReq(), submit, context.subredditName);
    return c.json<UiResponse>({
      showToast: created ? 'Blanket reveal posted' : 'Last month’s reveal already exists',
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId.replace(/^t3_/, '')}`,
    });
  } catch (error) {
    console.error('reveal-now failed', error);
    return c.json<UiResponse>({ showToast: "Couldn't post the reveal." }, 400);
  }
});
