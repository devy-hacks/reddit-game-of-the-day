# CLAUDE.md — Loom

> Weave today's pattern on a real loom. Your finished strip gets stitched into the subreddit's shared blanket.

Entry for **Reddit's Game of the Day Hackathon** (Devpost). **Deadline: 8 Dec 2026, 18:00 PST (9 Dec 03:00 CET).** Features freeze on **6 Dec**. **Submit by 7 Dec.** 7 Dec–8 Dec is for polish, the demo, the video and the write-up only.

You are the lead engineer. Read this whole file before coding. When unsure about a Devvit API, **check the official docs or the template source; never guess an API name.**

---

## 1. Why Loom (competitor context)

Our scan of ~156 public competitor repos (`jl-wearing.github.io/recon-remote`):
- **Crowded:** mysteries (20), skill/physics (20), packing (19), light/laser (17), word/logic (17), route drawing (16), crowd polls (13), "guess the thing" (11). One other textile entry: **Patchwork**, a timed Set-style quilt-patch matching game with a leaderboard. Loom's difference: real loom logic, no timer, and one blanket the whole subreddit weaves together.
- **The top-ranked entries share 3 traits:** (1) a one-sentence idea, (2) the community is part of the game, not a leaderboard beside it, (3) proof of polish up front (demo video, live subreddit, judges' guide, tests).
- *Paanai* (real historical pots, shared kiln) ranked 5th on cultural identity and craft. Loom goes after the same strengths with a fresher mechanic and a phone-friendly puzzle (tapping, no finger-sculpting).

**Our story:** built by a developer living in Lesotho, inspired by Southern African textile geometry. Use it in the About sheet, README and video, not as on-screen decoration.

### Judging criteria → our answer
| Criterion | Answer |
|---|---|
| Delightful UX | One tap changes stripes across the whole cloth, which is instantly satisfying. No timer. Tactile loom sounds (optional) |
| Polish | Fits the viewport, playable inline, has tests, an a11y check, JUDGES.md, a demo video |
| Reddit-y | A shared subreddit blanket with a username on every strip, comment sharing, weaver flair, monthly blanket reveal post |
| Daily content | A hand-designed motif every day, with difficulty that ramps through the week; auto-posted by the scheduler |

### Hard don'ts
- No timers, lives or "wrong" screens. The cloth just shows how close you are.
- No Reddit-themed art (Snoo, karma, upvote arrows).
- **Cultural care:** motifs are *original geometric designs inspired by* Southern African textiles. **Do not** copy any commercial blanket's design (e.g. specific Aranda/Seanamarena blankets) and **do not** state the meaning of a symbol unless Jemima has verified it from a real source. Put a `TODO(jemima-verify)` on any cultural copy.
- No AI-slop look: no default component-kit styling, no generic gradients, and all copy written in a plain, warm, human voice.

---

## 2. The puzzle (a real weaving draft, simplified)

Real looms make patterns from a **draft** with 3 parts. Loom uses the same maths:

- **Threading** (given): each of the 8 warp columns is threaded to one of 4 **shafts** (shown as a coloured marker on top of each column).
- **Treadling** (given): each of the 8 weft rows uses one of 4 **treadles** (shown as a marker beside each row).
- **Tie-up** (the player edits this): a 4×4 grid of toggles. `tieup[treadle][shaft] = true` means that treadle lifts that shaft.

**Cloth rule:** cell `(row r, col c)` shows the **warp colour** when `tieup[treadling[r]][threading[c]]` is true, and the **weft colour** otherwise.

**Goal:** make the cloth match the target motif.

Why it's fun: flipping one tie-up cell changes a whole repeating block of the cloth at once. Players read the target, spot the repeats, and work backwards. It's an "aha" logic puzzle with an immediate, beautiful result.

### Difficulty ramp (over the week)
- **Mon–Tue:** 2 shafts × 2 treadles (only 4 toggles), 6×6 cloth.
- **Wed–Thu:** 3×3, 8×8 cloth.
- **Fri:** 4×4, 8×8.
- **Sat–Sun ("master weave"):** 4×4, plus 2 threading columns hidden that the player must also set. The cloth is 10×10.

### Scoring (gentle)
- The target is always solvable, and the solution is unique (the generator checks this).
- **Par** = the minimum number of toggles needed. The result shows "Woven in 9 moves (par 7)". Undo is free and doesn't count.
- A **"Hint thread"** button highlights one tie-up cell that's currently wrong. It's allowed, and the result card shows the hint count. No shame.

### After solving: choose your colourway
Pick 1 of 6 curated two-colour palettes (warp/weft). This is personal expression: it's what makes the community blanket colourful.

---

## 3. The shared blanket (the community core)

- Every solved strip, in its chosen colourway, is stitched into **today's band** of the subreddit blanket. Strips are placed in order of completion.
- Each day adds a new band. Each month is one blanket. **Tapping a strip** shows the weaver's `u/name`, snoovatar, moves and day.
- **Blanket view:** zoomable and pannable. "Find my strips" highlights yours.
- **Monthly reveal:** on the 1st, the scheduler creates a "The [Month] blanket is finished" post showing the full blanket image and the top stats.
- **Cold start (judges may play in a quiet sub):** the blanket starts with a designed border. If today's band has fewer than 5 strips, show "You're weaver #3 today. Come back tonight to see the band fill in". The team and friends play the demo sub daily from 3 Dec. **Never fake weavers.**

### Sharing
`Share my strip` posts a comment (as the user if the Devvit permissions allow it; otherwise an app comment that tags them):
```
Loom #12 · woven in 9 (par 7) · 0 hints
🟫🟨🟫🟨🟫🟨
🟨🟫🟨🟫🟨🟫
... (the cloth in emoji squares, matching the chosen colourway as closely as emoji allow)
```

### Flair (stretch)
After 3 days woven, offer the user flair "Weaver · N strips". At 7 days: "Master weaver". Only if the app has mod permission; otherwise skip without errors.

---

## 4. Daily content

`src/shared/motifs/*.json`: **at least 30 designed motifs** (enough to cover the judging window plus a buffer). Schema:
```json
{
  "id": "m-012",
  "name": "Mountain step",
  "inspiration": "TODO(jemima-verify) short, verified note or leave empty",
  "size": { "rows": 8, "cols": 8 },
  "shafts": 3, "treadles": 3,
  "threading": [0,1,2,1,0,1,2,1],
  "treadling": [0,1,2,1,0,1,2,1],
  "solutionTieup": [[1,0,0],[0,1,0],[0,0,1]],
  "hiddenThreading": []
}
```
The target cloth is **computed** from the draft. It's never stored separately, so it can't drift out of sync.

`scripts/validate-motifs.ts` (runs in CI) checks:
- the schema is valid and the sizes match the difficulty for the motif's scheduled weekday
- **the solution is unique** (brute-force every tie-up, max 2^16, plus hidden-threading combos)
- the motif isn't trivial (par ≥ 2) and isn't a flat stripe
- there are no duplicate motifs

Also write `scripts/motif-designer.ts`: a tiny CLI or HTML page that lets Jemima draw drafts and export JSON. That way, designing 30 motifs takes hours, not days.

---

## 5. Architecture (Devvit Web + React)

Scaffold from the **official Devvit Web React template** (`npm create devvit@latest`, React):
```
src/
  client/   React webview: StartCard, Loom (cloth + tie-up), Result, Blanket
  server/   /api/* for the client, /internal/* for scheduler/menu
  shared/   types, weave.ts (pure cloth maths), motifs/, palettes
devvit.json
```
Check each of these against the current docs:
- The client calls `fetch('/api/...')`. The server uses `@devvit/web/server` (`redis`, `reddit`, `context`, `scheduler`). The server bundle must be **CommonJS**.
- **Scheduler:** a daily cron at 00:05 UTC creates `Loom #N — <motif name>`; a monthly cron creates the blanket reveal post. Add a **mod menu item**, "Post today's Loom now", for demos.
- **Inline play:** the start card and the puzzle must work inside the feed post and fit a 360×640 phone with no page scroll. Check the docs for the inline/expanded entrypoint config.
- The cloth renders as a **single `<canvas>` or SVG** (not 100 divs) so it stays smooth on low-end phones.

### Redis keys (`{d}` = day number, `{m}` = month key like `2026-12`)
```
day:{d}:motif               -> motif id (pinned the first time the day is read)
post:{postId}:day           -> day number (never trust the client's day)
post:{postId}:kind          -> "daily" | "reveal:{m}"
day:{d}:done                -> hash userId -> JSON {username, palette, moves, hints, position, ts}  // HSETNX = "already played" check
day:{d}:band                -> sorted set userId, score = completion position (Devvit Redis has no lists)
day:{d}:count               -> number of weavers (INCRBY gives the position)
day:{d}:hints               -> hash userId -> hints used
user:{userId}:days          -> sorted set of days woven (counter + gentle streak)
user:{userId}:inprogress:{d}-> current tie-up state (so a weaver can leave and resume), 3-day TTL
blanket:{m}:days            -> sorted set of day numbers in this month's blanket
posts:daily / posts:reveal  -> hash day|month -> postId (cron never double-posts)
flair:given                 -> hash username -> last flair text
day:{d}:candidates          -> JSON array of 3 motif ids: the ballot for day d+1
day:{d}:votes               -> hash motifId -> votes cast during day d
day:{d}:voters              -> hash userId -> motifId (HSETNX = one vote each)
day:{d}:picked              -> set when day d's motif won the vote (total votes)
```
All keys live in `src/server/core/store.ts`. Submission is **idempotent** via `HSETNX day:{d}:done userId`. The server **re-computes the cloth from the submitted tie-up and verifies the match** before accepting. Never trust a client-sent "solved" flag.

### Endpoints
- `GET  /api/init` → motif (without the solution), day, saved progress, your result if you've already played, band size (or `{kind:'reveal', month}` on a monthly reveal post)
- `POST /api/progress` `{tieup, threadingGuess?}` → saves progress (throttled on the client)
- `POST /api/solve` `{tieup, threadingGuess?, moves, hints, palette}` → verifies, stores, returns the result card + band position
- `POST /api/hint` `{tieup, threadingGuess?}` → one wrong cell (counted on the server; free once nothing is wrong)
- `GET  /api/blanket?month=&offset=` → bands for the month (150 strips per band per page)
- `GET  /api/weaver/:username` → snoovatar for the tapped strip
- `POST /api/share` → comment
- `GET  /api/vote` → tomorrow's 3 candidates (target cloth only) and live counts; `POST /api/vote` `{motifId}` (only after solving today)
- `GET  /api/warmup` → an easy motif for newcomers, never stored
- `/internal/scheduler/daily-post`, `/internal/scheduler/monthly-reveal`, `/internal/menu/post-now`, `/internal/menu/reveal-now`, `/internal/triggers/on-app-install`

**Hint and solution logic live on the server**, so the solution never ships to the client.

---

## 6. Visual & interaction spec

- **Identity: "wool and dusk".** A warm dark-wool background (`#2A2320`), off-white text (`#F3EDE4`), and 6 curated colourways inspired by earthy Southern African palettes (ochre, maize, deep red, indigo, slate, cream). Every colourway must meet a contrast check between warp and weft (also check simulated colour-blindness). Add a subtle wool texture via CSS noise, kept very light.
- **Layout (phone):** target motif thumbnail (top-left, small) | the cloth (centre, large) | tie-up grid (bottom, large tap targets ≥ 48px). Threading markers sit above the cloth columns and treadle markers beside the rows, colour-matched to the tie-up's row/column headers so the logic is visible.
- **"Matching" feedback:** cells that already match the target get a soft glow; a progress thread fills along the edge ("41 / 64 matched").
- **Solve moment (spend time here, it's the delight):** the shuttle sweeps across, the cloth ripples, the colourway picker slides up, then your strip flies into the blanket band. Under 2.5s. Skippable. Respect `prefers-reduced-motion`.
- **Sound:** off by default. Soft wooden clack on each toggle; a warm chord on solve.
- **Onboarding:** no instruction wall. Monday-level puzzles are the tutorial. The first time, one ghost hint pulses on a tie-up cell with the caption "Tap to lift a thread". After the first toggle, a second caption: "Match the pattern in the corner". That's it.
- **Accessibility:** a high-contrast mode, a pattern overlay (dots on warp cells) so colour is never the only cue, keyboard play (arrow keys + space on the tie-up), ARIA labels ("Treadle 2, shaft 3, lifted"), and aria-live progress updates. Use a legible font (e.g. Atkinson Hyperlegible, OFL, bundled) and a display font for the wordmark.
- Empty, loading and error states are designed, not left as defaults.

---

## 7. Quality bar
- **Vitest:** `weave.ts` (cloth computation, matching count, par/uniqueness solver, hidden-threading solver), motif validation, server verification (rejects fake solves), idempotent submit, and the band ordering. Aim for 60+ meaningful tests.
- **Accessibility:** axe (`@axe-core/playwright` or `vitest-axe`) with zero serious violations.
- **CI:** GitHub Actions running typecheck, lint, tests and `validate-motifs`.
- Before calling any task done: typecheck and tests pass, and you've written down how to verify it in the playtest subreddit.

---

## 8. Deliverables
1. **App uploaded to developers.reddit.com** and playtested, **not submitted for publishing** (per the rules).
2. **Demo subreddit** (e.g. r/LoomDaily; check it's available): today's public post, a pinned "How Loom works", and several days of a real blanket.
3. **`JUDGES.md`** plus a "For judges" section at the top of the README: a 30-second tour, the Reddit features used (custom posts, scheduler, Redis, comments, snoovatars, flair, menu actions), how to test cold start, test and axe results, and the cultural-inspiration note (verified).
4. **Demo video** (60–90s, filmed on a phone): start card → first toggle → aha → solve animation → strip joins the blanket → zoom out on the blanket.
5. **Devpost write-up** in a plain human voice. **`FEEDBACK.md` friction log**: every Devvit problem you hit, with the steps to reproduce it and a suggested fix (this feeds the Feedback Award survey).

---

## 9. Build order (each stage must work on a real test subreddit before moving on)
1. **Day 1 (1 Dec):** Scaffold the template and get it running in playtest. Add `weave.ts` with tests (cloth computation, solver). Build the motif designer and make 5 motifs.
2. **Day 2:** Loom screen: canvas cloth, tie-up grid, live updates, match glow, undo. `/api/today`, `/api/progress`.
3. **Day 3:** `/api/solve` with server verification, the result card, the colourway picker, the solve animation. Hints.
4. **Day 4:** Blanket band + blanket view, tap a strip to see its weaver, the cold-start state. Scheduler daily post and mod menu item.
5. **Day 5:** Visual identity pass, sound, accessibility (keyboard, ARIA, pattern overlay, axe). Reach 20 motifs.
6. **Day 6 (6 Dec, freeze):** Share comment, days counter, monthly reveal job, flair (stretch). Reach 30 motifs. CI green.
7. **Day 7 (7 Dec):** Real-phone bug bash (iOS and Android Reddit apps plus desktop), JUDGES.md, README, the video, the demo sub. **Submit.**
8. **Day 8:** Buffer only.

### Cut list (cut from the top if behind)
Flair → monthly reveal post → sound → hidden-threading weekend mode (use 4×4 instead) → hints.
**Never cut:** inline puzzle, solve moment, colourway, shared blanket band, cold-start state, daily scheduler, JUDGES.md.

---

## 9b. As built (notes that differ from the plan above)
- One post entrypoint (`index.html`, height `tall`) plays everything inline; there's no separate expanded entry.
- Motifs carry a `level` field (`easy|medium|hard|master`). The weekday comes from the **UTC** date of the post's day; Loom #1 is 1 Dec 2026. `motifForDay` walks each level's pool in id order, so no `motif:used` key is needed.
- The motif designer is `scripts/motif-designer.html` (open in a browser). `scripts/seed-motifs.ts` drafted the launch set.
- `npm run preview` runs the real game logic with an in-memory Redis for local dev and the Playwright tests.
- Par = lifted cells in the solution + 1 per hidden column. Undo doesn't add a move; it doesn't remove one either.
- Devvit friction is logged in `FEEDBACK.md`.
- Onboarding (replaces the ghost-hint plan in §6): the first tap on **Weave** opens a practice loom over the screen (`src/client/loom/Tutorial.tsx`, 2×2 tie-up, 4×4 cloth, one peg to find, hard-coded, never sent to the server). It sets the `onboarded` flag on finish or Skip. The **?** sheet replays it.
- Tapping a peg flashes the block of cloth it controls for 600 ms (a steady outline when Still or reduced motion is on), so touch players see what hover shows on desktop.
- **Pick tomorrow's pattern** (`src/server/core/vote.ts`): after weaving day d, players vote on 3 motifs for d+1 (the rotation's pick plus 2 others from the same level, none shown in the last 7 days). A clear winner with ≥1 vote is pinned as d+1's motif by `motifFor` the first time anything reads that day (the cron calls it explicitly too), and the post title gets `(picked by r/<sub>)`. A tie or no votes pins nothing, so the rotation decides. Voting closes at 00:00 UTC or once d+1 is pinned. The rotation itself doesn't shift, so a voted-in motif can come round again later.
- **Coming back tomorrow:** the result card's footer is a "your week" row (Mon–Sun pips sized along the difficulty ramp, filled when woven; `weekOf` in `calendar.ts`), the streak, "Tomorrow: <level> · opens in Xh Ym" (a countdown to the next puzzle, not a play timer), and a one-time **Get tomorrow's pattern in your feed** link → `POST /api/join` → `reddit.subscribeToCurrentSubreddit()` (covered by `scope: "user"`; `user:{id}:joined` hides it afterwards). The start card shows "N days in a row. Today keeps it going." to returning weavers; broken streaks are never mentioned.
- A newcomer whose first visit lands on a hard or master day is offered an unranked warm-up (`GET /api/warmup`, an easy motif). It never touches Redis: no strip, no streak, no hints, no progress.

## 10. Working agreements
- Make small commits with clear messages. Don't reformat unrelated files.
- Use plain React state (one reducer for the Loom screen). Don't add a UI kit or state library.
- No external network calls from the client. Fonts and audio are bundled.
- If a Devvit capability behaves differently from what this file says: stop, check the docs, update this file, and add an entry to `FEEDBACK.md`.
