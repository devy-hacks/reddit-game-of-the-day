/**
 * README screenshots and GIF frames, captured from the local preview at phone size.
 *
 *   npm run build
 *   PORT=5399 PREVIEW_DAY=4 PREVIEW_SEED=11 npx tsx scripts/preview-server.ts   (in another shell)
 *   npx tsx scripts/capture-screens.ts
 *
 * Writes docs/*.png and docs/frames/*.png (stitched into docs/solve.gif separately).
 * The preview's blanket holds sample weavers, so README captions must say so.
 */
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { motifForDay } from '../src/shared/calendar';
import { MOTIFS } from '../src/shared/motifs';

const BASE = process.env.BASE ?? 'http://localhost:5399';
const DAY = Number(process.env.PREVIEW_DAY ?? 4);
const OUT = join(import.meta.dirname, '..', 'docs');
const FRAMES = join(OUT, 'frames');

const motif = motifForDay(DAY, MOTIFS);
const pegs: [number, number][] = [];
motif.solutionTieup.forEach((row, t) => row.forEach((v, s) => v && pegs.push([t, s])));

let frame = 0;
async function snap(page: Page, holdMs = 0) {
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.screenshot({ path: join(FRAMES, `${String(frame++).padStart(3, '0')}.png`) });
}

const peg = (page: Page, t: number, s: number) =>
  page.getByRole('button', { name: new RegExp(`Treadle ${'ABCD'[t]}, shaft ${s + 1},`) });

async function main() {
  rmSync(FRAMES, { recursive: true, force: true });
  mkdirSync(FRAMES, { recursive: true });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => localStorage.setItem('loom:flag:onboarded', '1'));
  const page = await ctx.newPage();

  // 1. Start card.
  await page.goto(`${BASE}/?user=jemima`);
  await page.getByRole('button', { name: 'Weave' }).waitFor();
  await page.screenshot({ path: join(OUT, 'start-card.png') });
  await snap(page);
  await snap(page);

  // 2. The loom, partway through, with a hint showing.
  await page.getByRole('button', { name: 'Weave' }).click();
  await peg(page, 0, 0).waitFor();
  await snap(page, 300);
  const [first, ...rest] = pegs;
  await peg(page, first![0], first![1]).click();
  await snap(page, 250);
  await page.getByRole('button', { name: /Hint thread/ }).click();
  await page.getByText(/the glowing peg/).waitFor();
  await page.screenshot({ path: join(OUT, 'loom-hint.png') });
  await snap(page);
  await snap(page);

  // 3. Solve it, one frame per peg, then the shuttle sweep.
  const hinted = page.locator('.peg.hinted');
  if (await hinted.count()) {
    await hinted.first().click();
    await snap(page, 250);
  }
  for (const [t, s] of rest) {
    if ((await peg(page, t, s).getAttribute('aria-pressed')) === 'true') continue;
    await peg(page, t, s).click();
    await snap(page, 250);
  }
  for (let i = 0; i < 8; i++) await snap(page, 120);

  // 4. Colourway.
  await page.getByRole('heading', { name: 'Choose your colourway' }).waitFor();
  await snap(page, 300);
  await page.getByText('Deep red & cream').click();
  await page.screenshot({ path: join(OUT, 'colourway.png') });
  await snap(page);
  await snap(page);
  await page.getByRole('button', { name: 'Stitch it into the blanket' }).click();

  // 5. Result card.
  await page.getByRole('heading', { name: /Woven in/ }).waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(OUT, 'result.png') });
  for (let i = 0; i < 4; i++) await snap(page, 200);

  // 6. Blanket.
  await page.getByRole('button', { name: 'See the blanket' }).click();
  await page.getByRole('heading', { name: /blanket/ }).waitFor();
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(OUT, 'blanket.png') });
  for (let i = 0; i < 6; i++) await snap(page, 200);

  await browser.close();
  console.log(`motif ${motif.id} (${motif.name}), ${frame} frames`);
}

void main();
