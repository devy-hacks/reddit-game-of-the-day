import { Hono } from 'hono';
import type { Context as HonoContext } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  JoinResponse,
  ShareResponse,
  SolveResponse,
  WeaverResponse,
} from '../../shared/api';
import { MOTIFS } from '../../shared/motifs';
import { shareText } from '../../shared/share';
import { targetCloth, par } from '../../shared/weave';
import {
  GameError,
  flairFor,
  getBlanket,
  getHint,
  getStrip,
  getToday,
  getWarmup,
  getVote,
  castVote,
  saveProgress,
  solve,
} from '../core/game';
import type { Req } from '../core/game';
import { keys } from '../core/store';

export const api = new Hono();

async function buildReq(): Promise<Req> {
  const username = context.username ?? (context.userId ? await reddit.getCurrentUsername() : undefined);
  return {
    redis,
    motifs: MOTIFS,
    nowMs: Date.now(),
    postId: context.postId,
    userId: context.userId,
    username: username ?? undefined,
  };
}

async function readJson(c: HonoContext): Promise<unknown> {
  try {
    return await c.req.json<unknown>();
  } catch {
    throw new GameError('Expected a JSON body.');
  }
}

function fail(c: HonoContext, error: unknown) {
  if (error instanceof GameError) {
    return c.json<ErrorResponse>({ status: 'error', message: error.message }, error.status);
  }
  console.error('Loom API error', error);
  return c.json<ErrorResponse>({ status: 'error', message: 'Something snagged. Try again.' }, 500);
}

api.get('/init', async (c) => {
  try {
    const req = await buildReq();
    if (req.postId) {
      const kind = await redis.get(keys.postKind(req.postId));
      if (kind?.startsWith('reveal:')) {
        return c.json<InitResponse>({ status: 'ok', kind: 'reveal', month: kind.slice('reveal:'.length) });
      }
    }
    return c.json<InitResponse>(await getToday(req));
  } catch (e) {
    return fail(c, e);
  }
});

api.get('/warmup', (c) => {
  try {
    return c.json(getWarmup({ motifs: MOTIFS, nowMs: Date.now() }));
  } catch (e) {
    return fail(c, e);
  }
});

api.get('/vote', async (c) => {
  try {
    return c.json(await getVote(await buildReq()));
  } catch (e) {
    return fail(c, e);
  }
});

api.post('/vote', async (c) => {
  try {
    return c.json(await castVote(await buildReq(), await readJson(c)));
  } catch (e) {
    return fail(c, e);
  }
});

api.post('/progress', async (c) => {
  try {
    return c.json(await saveProgress(await buildReq(), await readJson(c)));
  } catch (e) {
    return fail(c, e);
  }
});

api.post('/hint', async (c) => {
  try {
    return c.json(await getHint(await buildReq(), await readJson(c)));
  } catch (e) {
    return fail(c, e);
  }
});

/** Flair is a stretch goal: only when the app can set it, and never fatal. */
async function maybeFlair(req: Req, daysWoven: number): Promise<string | null> {
  const text = flairFor(daysWoven);
  if (!text || !req.username) return null;
  try {
    const given = await redis.hGet(keys.flairGiven, req.username);
    if (given === text) return null;
    await reddit.setUserFlair({ subredditName: context.subredditName, username: req.username, text });
    await redis.hSet(keys.flairGiven, { [req.username]: text });
    return text;
  } catch {
    return null;
  }
}

api.post('/solve', async (c) => {
  try {
    const req = await buildReq();
    const result = await solve(req, await readJson(c));
    if (!result.alreadySolved) result.flair = await maybeFlair(req, result.daysWoven);
    return c.json<SolveResponse>({ status: 'ok', result });
  } catch (e) {
    return fail(c, e);
  }
});

api.get('/blanket', async (c) => {
  try {
    return c.json(await getBlanket(await buildReq(), c.req.query('month'), c.req.query('offset')));
  } catch (e) {
    return fail(c, e);
  }
});

const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;

api.get('/weaver/:username', async (c) => {
  const username = c.req.param('username');
  if (!USERNAME_RE.test(username)) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Unknown weaver.' }, 400);
  }
  try {
    const snoovatar = (await reddit.getSnoovatarUrl(username)) ?? null;
    return c.json<WeaverResponse>({ status: 'ok', username, snoovatar });
  } catch {
    return c.json<WeaverResponse>({ status: 'ok', username, snoovatar: null });
  }
});

/**
 * "Get tomorrow's pattern in your feed": joins the subreddit as the weaver, so
 * the next daily post shows up at home. A no-op if they're already a member.
 */
api.post('/join', async (c) => {
  try {
    const req = await buildReq();
    if (!req.userId) throw new GameError('Log in to join.', 401);
    await reddit.subscribeToCurrentSubreddit();
    await redis.set(keys.userJoined(req.userId), '1');
    return c.json<JoinResponse>({ status: 'ok', joined: true });
  } catch (e) {
    if (e instanceof GameError) return fail(c, e);
    console.error('Loom join error', e);
    return c.json<ErrorResponse>({ status: 'error', message: "Couldn't join just now. Try again in a moment." }, 500);
  }
});

api.post('/share', async (c) => {
  try {
    const req = await buildReq();
    const postId = context.postId;
    if (!postId) throw new GameError('Open Loom from its post to share.');
    const { day, motif, strip } = await getStrip(req);
    const base = {
      day,
      moves: strip.moves,
      par: par(motif),
      hints: strip.hints,
      palette: strip.palette,
      cloth: targetCloth(motif),
    };
    // Try to comment as the weaver; fall back to the app account with a credit line.
    try {
      const comment = await reddit.submitComment({ id: postId, text: shareText(base), runAs: 'USER' });
      return c.json<ShareResponse>({ status: 'ok', asUser: true, commentUrl: comment.permalink ?? null });
    } catch {
      const comment = await reddit.submitComment({
        id: postId,
        text: shareText({ ...base, username: strip.username }),
        runAs: 'APP',
      });
      return c.json<ShareResponse>({ status: 'ok', asUser: false, commentUrl: comment.permalink ?? null });
    }
  } catch (e) {
    return fail(c, e);
  }
});
