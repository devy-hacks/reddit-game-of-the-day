/**
 * Local preview without Reddit: serves the built client and a fake /api backed
 * by the real game logic and an in-memory Redis.
 *
 *   npm run build && npm run preview          # http://localhost:5199
 *   PREVIEW_DAY=5 npm run preview             # pretend it's Loom #5 (a master weave)
 *   PREVIEW_SEED=12 npm run preview           # pre-fill 12 other weavers in today's band
 *
 * Add ?user=name to the URL to play as someone else.
 * This is a dev tool only; Devvit runs the real server in src/server.
 */
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { EPOCH_MS, motifForDay } from '../src/shared/calendar';
import { MOTIFS } from '../src/shared/motifs';
import { PALETTES } from '../src/shared/palettes';
import { shareText } from '../src/shared/share';
import { par, targetCloth, tieupFromNumbers } from '../src/shared/weave';
import {
  GameError,
  getBlanket,
  getHint,
  getStrip,
  getToday,
  getWarmup,
  getVote,
  castVote,
  saveProgress,
  solve,
} from '../src/server/core/game';
import type { Req } from '../src/server/core/game';
import { keys } from '../src/server/core/store';
import { memoryRedis } from '../src/server/test/memory-redis';

const PORT = Number(process.env.PORT ?? 5199);
const DAY = Number(process.env.PREVIEW_DAY ?? 0);
const SEED = Number(process.env.PREVIEW_SEED ?? 0);
const redis = memoryRedis();
const POST = 't3_preview';
const now = () => (DAY > 0 ? EPOCH_MS + (DAY - 1) * 86_400_000 + 43_200_000 : Date.now());

function req(user: string | undefined): Req {
  return {
    redis,
    motifs: MOTIFS,
    nowMs: now(),
    postId: POST,
    userId: user ? `t2_${user}` : undefined,
    username: user,
  };
}

async function seed() {
  const day = Math.floor((now() - EPOCH_MS) / 86_400_000) + 1;
  await redis.set(keys.postDay(POST), String(day));
  const names = ['thandi', 'lerato', 'mpho', 'kgosi', 'naledi', 'tumelo', 'palesa', 'teboho', 'dineo', 'katleho'];
  // A few past days so the blanket has some history.
  for (let d = Math.max(1, day - 3); d <= day; d++) {
    const m = motifForDay(d, MOTIFS);
    const count = d === day ? SEED : 3 + ((d * 7) % 6);
    for (let i = 0; i < count; i++) {
      const name = `${names[i % names.length]}${i >= names.length ? i : ''}`;
      const pid = `t3_seed${d}`;
      await redis.set(keys.postDay(pid), String(d));
      await solve(
        { ...req(name), postId: pid },
        {
          tieup: tieupFromNumbers(m.solutionTieup),
          threadingGuess: m.threading,
          moves: par(m) + (i % 4),
          palette: PALETTES[(i + d) % PALETTES.length]!.id,
        }
      );
    }
  }
}

const app = new Hono();
const user = (c: { req: { header: (n: string) => string | undefined } }) => {
  const ref = c.req.header('referer') ?? '';
  const m = /[?&]user=([A-Za-z0-9_-]+)/.exec(ref);
  if (m?.[1] === 'anon') return undefined;
  return m?.[1] ?? 'you';
};

function wrap<T>(fn: () => Promise<T>) {
  return fn().then(
    (v) => ({ ok: true as const, v }),
    (e: unknown) => ({ ok: false as const, e })
  );
}

app.get('/api/init', async (c) => {
  const r = await wrap(() => getToday(req(user(c))));
  return r.ok ? c.json(r.v) : fail(c, r.e);
});
app.get('/api/warmup', (c) => c.json(getWarmup(req(user(c)))));
app.get('/api/vote', async (c) => {
  const r = await wrap(() => getVote(req(user(c))));
  return r.ok ? c.json(r.v) : fail(c, r.e);
});
app.post('/api/vote', async (c) => {
  const body = await c.req.json();
  const r = await wrap(() => castVote(req(user(c)), body));
  return r.ok ? c.json(r.v) : fail(c, r.e);
});
app.post('/api/progress', async (c) => {
  const body = await c.req.json();
  const r = await wrap(() => saveProgress(req(user(c)), body));
  return r.ok ? c.json(r.v) : fail(c, r.e);
});
app.post('/api/hint', async (c) => {
  const body = await c.req.json();
  const r = await wrap(() => getHint(req(user(c)), body));
  return r.ok ? c.json(r.v) : fail(c, r.e);
});
app.post('/api/solve', async (c) => {
  const body = await c.req.json();
  const r = await wrap(() => solve(req(user(c)), body));
  return r.ok ? c.json({ status: 'ok', result: r.v }) : fail(c, r.e);
});
app.get('/api/blanket', async (c) => {
  const r = await wrap(() => getBlanket(req(user(c)), c.req.query('month'), c.req.query('offset')));
  return r.ok ? c.json(r.v) : fail(c, r.e);
});
app.get('/api/weaver/:name', (c) => c.json({ status: 'ok', username: c.req.param('name'), snoovatar: null }));
// Joining the subreddit can't happen locally; remember the tap like the real route does.
app.post('/api/join', async (c) => {
  const name = user(c);
  if (!name) return c.json({ status: 'error', message: 'Log in to join.' }, 401);
  await redis.set(keys.userJoined(req(name).userId!), '1');
  return c.json({ status: 'ok', joined: true });
});
app.post('/api/share', async (c) => {
  const r = await wrap(() => getStrip(req(user(c))));
  if (!r.ok) return fail(c, r.e);
  const { day, motif, strip } = r.v;
  console.log(
    '\n--- comment that would be posted ---\n' +
      shareText({ day, moves: strip.moves, par: par(motif), hints: strip.hints, palette: strip.palette, cloth: targetCloth(motif) })
  );
  return c.json({ status: 'ok', asUser: true, commentUrl: null });
});

function fail(c: { json: (b: unknown, s: number) => Response }, e: unknown) {
  if (e instanceof GameError) return c.json({ status: 'error', message: e.message }, e.status);
  console.error(e);
  return c.json({ status: 'error', message: 'Something snagged. Try again.' }, 500);
}

app.use('/*', serveStatic({ root: './dist/client' }));

await seed();
serve({ fetch: app.fetch, port: PORT });
console.log(`Loom preview on http://localhost:${PORT}  (day ${DAY || 'today'}, ${SEED} seeded weavers)`);
