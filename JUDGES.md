# Loom: a guide for judges

Thank you for playing. This page is the short way through.

## 30-second tour

1. **Start card (inline in the feed).** Today's pattern, its name, and one button: **Weave**. Comfort toggles sit on the card: Sound, Contrast, Dots, Still.
2. **The loom.** Pattern top-left, the cloth in the middle, the tie-up at the bottom. Tap a peg to lift a thread. Watch the whole cloth respond.
3. **The solve moment.** When the cloth matches, a shuttle sweeps across and the colourway picker slides up. Choose one of six.
4. **The result card.** Moves against par, hints used, and your strip flying into today's band of the community blanket.
5. **The blanket.** Each band is a day; each strip is a weaver. Tap a strip to see who wove it (name, snoovatar, moves). **Find my strips** highlights yours.

## Why people come back tomorrow

Loom is built around one day at a time, with gentle reasons to return and no punishment for missing a day.

- **The week climbs.** Monday is Gentle (2×2), the weekend is the Master weave (4×4 with hidden threads). The result card shows **your week** as seven pips that grow along that ramp, filled for each day you wove, so Saturday's big weave is always in view.
- **The subreddit picks tomorrow.** After weaving, you vote on tomorrow's pattern from three small cloths. When the vote picks it, the next post says so: *"Chosen by this subreddit."*
- **Your strip is waiting in the band.** The cold-start line ("Come back tonight to see the band fill in") is true: tonight the band has grown around your strip.
- **A soft countdown, not a timer.** *"Tomorrow: Steady · opens in 7 h 12 m."* Nothing is timed while you play.
- **One tap to keep it in your feed.** *"Get tomorrow's pattern in your feed"* joins the subreddit (`reddit.subscribeToCurrentSubreddit`), so the next daily post turns up at home. It's offered once and then gets out of the way.
- **Streaks that forgive.** The start card welcomes you back ("3 days in a row. Today keeps it going."). A streak survives until you've missed a whole day, and a broken one is never mentioned. Flair arrives at 3 and 7 strips.
- **The blanket grows all month.** On the 1st, the scheduler posts the finished blanket with every weaver's strip in it.

## What makes it Reddit-y

- **The community is the canvas.** Every strip carries a real `u/name`, placed in the order people finished. The blanket only exists because the subreddit weaves it together.
- **Share my strip** posts your cloth as an emoji grid comment, as you if Reddit allows it, otherwise from the app with your name on it.
- **Flair.** After 3 strips you get "Weaver · N strips"; after 7, "Master weaver". This only happens when the app can set flair, and it never errors if it can't.
- **Daily posts.** A scheduler job posts `Loom #N — <motif name>` at 00:05 UTC, and on the 1st it posts the finished blanket for the month before.

## Devvit features used

| Feature | Where |
|---|---|
| Custom post, inline web view | `devvit.json` → `post.entrypoints.default` (one entry, plays in the feed) |
| Scheduler (cron) | `daily-post` at `5 0 * * *`, `monthly-reveal` at `15 0 1 * *` → `src/server/routes/scheduler.ts` |
| Redis | All game state; key map in `src/server/core/store.ts` |
| Comments | `reddit.submitComment` with `runAs: 'USER'`, falling back to `'APP'` |
| Snoovatars | `reddit.getSnoovatarUrl` when you tap a strip |
| User flair | `reddit.setUserFlair` at 3 and 7 strips |
| Mod menu actions | "Post today's Loom now" and "Post last month's blanket" |
| Install trigger | Posts today's Loom as soon as the app is installed |
| Login prompt | `showLoginPrompt` for logged-out players who finish a weave |
| Subscribe | `reddit.subscribeToCurrentSubreddit` behind "Get tomorrow's pattern in your feed" |

## How to test cold start

A fresh test subreddit has no weavers, which is exactly what we designed for:

1. Install the app. The install trigger posts today's Loom straight away (or use the mod menu: **Post today's Loom now**).
2. Solve it. The result card says *"You're the 1st weaver today. Come back tonight to see the band fill in."* Today's band shows your strip plus empty dashed slots.
3. Open **See the blanket**. The designed border is there even when the blanket is almost empty, and today's band shows where the next strips will go.

We never invent weavers. Every strip on the blanket is a real person who solved the puzzle.

To test locally without Reddit: `npm run build && PREVIEW_SEED=0 npm run preview`, then open `http://localhost:5199`.

## Fair play

- The client never receives the answer. `/api/init` sends the target cloth and a threading with hidden columns blanked out.
- `/api/solve` re-weaves the cloth from the submitted tie-up and accepts it only if it matches. Any "solved" flag the client might send is ignored. There's a test that tries exactly that.
- Submitting is idempotent: `HSETNX` on the day's done-hash means a double tap or a replay can never add a second strip. There's a test that fires two submits at once.
- The day comes from `post:{postId}:day` on the server, never from the client.
- Reported moves can't go below par, and hints are counted on the server.

## How we test

- **229 Vitest tests:** cloth computation, matching, the uniqueness solver (including hidden threading), par, hints, input validation, palettes (contrast plus simulated protanopia, deuteranopia, tritanopia and achromatopsia), the calendar and weekly difficulty ramp, share text, motif schema and design rules, server verification, idempotent submit, band ordering, blanket paging, scheduled posts, the loom reducer, blanket layout, and rendered components checked with axe-core.
- **14 Playwright tests** in a real Chromium: the full loop (solve → colourway → result → blanket), returning after solving, the practice loom and warm-up for newcomers, hints that say what to do, keyboard-only play, touch outlines, no page scroll at 360×640, the loom fitting a short 360×520 inline post, and **@axe-core/playwright with zero serious or critical violations** (WCAG 2.1 A/AA, including colour contrast) on every screen and in high-contrast mode.
- **Motif validator** (`npm run validate:motifs`, in CI): schema, sizes per level, exactly one answer, par ≥ 2, no flat stripes, no duplicate cloths or names.
- **CI** (GitHub Actions): typecheck, lint, unit tests, motif validator, build, then the browser tests.

## Accessibility choices

- No timer, no lives, no failure screen. Undo is free.
- Colour is never the only cue: shaft markers are numbered circles, treadle markers are lettered squares, warp and weft carry different thread textures, and **Dots** marks every lifted thread.
- **High contrast** mode, and **Keep still** (no motion), which also follows `prefers-reduced-motion`.
- Full keyboard play: arrow keys move around the tie-up, Space or Enter lifts. Hidden threading columns are buttons.
- Every peg has a spoken label ("Treadle B, shaft 3, lifted"), progress is announced politely ("41 of 64 matched"), and the blanket has a text version for screen readers.
- Tap targets are at least 44px; tie-up pegs are about 48px on a typical phone.
- Atkinson Hyperlegible, a typeface designed for low-vision readers, is bundled locally.
- Sound is off by default.

## Where the motifs come from

Loom is made by a developer in Lesotho. The 35 motifs are original geometric designs built from classic loom structures (point draws, twills, rosepath, block weaves), inspired by Southern African textile geometry. They are not copies of any commercial blanket, and we don't claim meanings for any symbol.
