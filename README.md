# Loom

**Weave today's pattern on a real loom. Your finished strip gets stitched into the subreddit's shared blanket.**

An entry for Reddit's Game of the Day Hackathon, built on Devvit Web.

---

## For judges

**The 30-second tour**

1. Open today's Loom post. Tap **Weave**. It plays inline, right in the feed.
2. The small square top-left is the pattern. Tap pegs in the **tie-up** grid at the bottom. Each peg says "this treadle lifts this shaft", and flipping one changes a whole repeating block of the cloth at once.
3. Match the pattern. The shuttle sweeps across, and you pick one of six colourways.
4. Your strip joins **today's band** of the community blanket, next to everyone else's. Tap **See the blanket**, then tap any strip to meet its weaver.

There's no timer and no "wrong" screen. Undo is free. The cloth simply shows you how close you are.

More detail, including how to test cold start, is in **[JUDGES.md](JUDGES.md)**.

| | |
|---|---|
| Reddit features | Custom posts (inline), scheduler (daily post + monthly reveal), Redis, comments (as the user, with an app fallback), snoovatars, user flair, mod menu actions, install trigger |
| Tests | 176 Vitest tests (weave maths, solver, motif validation, server verification, idempotent submit, band order, components + axe) and 7 Playwright browser tests (full loop, keyboard play, no page scroll at 360×640, axe with colour contrast) |
| Content | 35 hand-checked motifs, each with exactly one answer (checked by a solver in CI) |

---

## How the puzzle works

Real looms make patterns from a **draft** with three parts:

- **Threading** (given): each warp column goes through one of the shafts (numbered markers along the top).
- **Treadling** (given): each weft row uses one treadle (lettered markers down the side).
- **Tie-up** (you set this): which shafts each treadle lifts.

Cell (row, column) shows the warp colour when that row's treadle lifts that column's shaft, and the weft colour otherwise. Point at a peg (focus or hover) and the cloth outlines every cell it controls, so the logic is visible.

Difficulty follows the week: Monday and Tuesday are 2×2 tie-ups on a 6×6 cloth; Wednesday and Thursday 3×3 on 8×8; Friday 4×4 on 8×8; at the weekend the "master weave" is 4×4 on 10×10 and two threading columns are missing, so you work those out too.

Moves are counted against **par** (the fewest toggles possible). Hints point at one wrong peg and are shown on your result card. No shame in using them.

## The blanket

Every solved strip, in the weaver's chosen colourway, is stitched into today's band in the order people finished. Each month is one blanket. On the 1st, the scheduler posts "The [Month] blanket is finished". The blanket view pans and pinch-zooms, and **Find my strips** highlights yours.

## Running it

Requires Node 22+.

```bash
npm install
npm run check        # typecheck, lint, unit tests, motif validator
npm run build
npm run preview      # local preview with real game logic and in-memory Redis: http://localhost:5199
npm run test:e2e     # Playwright + axe against the preview (after npm run build)
```

Preview options: `PREVIEW_DAY=5` (pretend it's Loom #5, a master weave), `PREVIEW_SEED=12` (12 other weavers in today's band), and `?user=name` in the URL to play as someone else. Use `?user=anon` to see the logged-out view.

On Reddit:

```bash
npm run login        # devvit login
npm run dev          # devvit playtest on your test subreddit
npm run deploy       # checks, then devvit upload (we don't publish during the hackathon)
```

### Adding motifs

Open `scripts/motif-designer.html` in a browser. Draw a draft, watch the checks (exactly one answer, par of at least 2, not a flat stripe), copy the JSON to `src/shared/motifs/m-0NN.json`, then run `npm run motifs:index && npm run validate:motifs`.

## Project layout

```
src/
  client/    React web view: start card, loom, colourway, result card, blanket
  server/    Hono routes (/api/* for the client, /internal/* for scheduler, menu, triggers)
             core/game.ts holds the rules and is tested against an in-memory Redis
  shared/    weave.ts (pure cloth maths + solver), motifs/, palettes, calendar, API types
scripts/     motif validator, designer, seed script, local preview server
e2e/         Playwright browser tests
```

The solution never ships to the client. The server re-weaves the cloth from your submitted tie-up and only accepts it if it matches.

## Credits and licences

- Built by a developer living in Lesotho, with motifs that are original geometric designs inspired by Southern African textile geometry. They are not copies of any commercial blanket.
- Fonts: [Atkinson Hyperlegible](https://brailleinstitute.org/freefont) (Braille Institute) and [DM Serif Display](https://fonts.google.com/specimen/DM+Serif+Display), both SIL Open Font License, bundled locally via Fontsource.
- Sounds are synthesised in the browser with Web Audio. There are no audio files.
- Built on the official Devvit Web React template (BSD-3-Clause).
