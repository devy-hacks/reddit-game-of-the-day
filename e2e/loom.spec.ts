import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// PREVIEW_DAY=5 is Sat 5 Dec: a master weave with hidden threading (m-026).
const motif = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src/shared/motifs/m-026.json'), 'utf8')) as {
  threading: number[];
  hiddenThreading: number[];
  solutionTieup: number[][];
};

async function seriousViolations(page: Page) {
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return res.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

async function noPageScroll(page: Page) {
  const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollHeight, window.innerHeight]);
  expect(scroll).toBeLessThanOrEqual(inner);
}

async function solve(page: Page, user: string) {
  await page.goto(`/?user=${user}`);
  await page.getByRole('button', { name: /Weave|Keep weaving/ }).click();
  for (const c of motif.hiddenThreading) {
    for (let i = 0; i <= motif.threading[c]!; i++) {
      await page.getByRole('button', { name: new RegExp(`Column ${c + 1} threading`) }).click();
    }
  }
  for (let t = 0; t < 4; t++) {
    for (let s = 0; s < 4; s++) {
      if (motif.solutionTieup[t]![s]) {
        await page.getByRole('button', { name: new RegExp(`Treadle ${'ABCD'[t]}, shaft ${s + 1},`) }).click();
      }
    }
  }
}

test('start card fits, reads well and has no serious a11y issues', async ({ page }) => {
  await page.goto('/?user=alice');
  await expect(page.getByRole('button', { name: 'Weave' })).toBeVisible();
  await noPageScroll(page);
  expect(await seriousViolations(page)).toEqual([]);
});

test('loom screen fits a 360×640 phone and passes axe', async ({ page }) => {
  await page.goto('/?user=bob');
  await page.getByRole('button', { name: 'Weave' }).click();
  await expect(page.getByRole('button', { name: 'Treadle A, shaft 1, down' })).toBeVisible();
  await noPageScroll(page);
  expect(await seriousViolations(page)).toEqual([]);
});

test('loom still fits a short inline post', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await page.goto('/?user=cara');
  await page.getByRole('button', { name: 'Weave' }).click();
  await expect(page.getByRole('button', { name: 'Treadle D, shaft 4, down' })).toBeInViewport();
  await noPageScroll(page);
});

test('full loop: solve → colourway → result → blanket', async ({ page }) => {
  await solve(page, 'dee');
  await expect(page.getByRole('heading', { name: 'Choose your colourway' })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByText('Deep red & cream').click();
  await page.getByRole('button', { name: 'Stitch it into the blanket' }).click();
  await expect(page.getByRole('heading', { name: /Woven in/ })).toBeVisible();
  await expect(page.getByText("You're the 3rd weaver today")).toBeVisible();
  await noPageScroll(page);
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole('button', { name: 'See the blanket' }).click();
  await expect(page.getByRole('heading', { name: /blanket/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Find my strips \(1\)/ })).toBeEnabled();
  expect(await seriousViolations(page)).toEqual([]);
});

test('coming back after solving shows the result, not the puzzle', async ({ page }) => {
  await solve(page, 'eve');
  await page.getByText('Slate & ochre').click();
  await page.getByRole('button', { name: 'Stitch it into the blanket' }).click();
  await expect(page.getByRole('heading', { name: /Woven in/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /Woven in/ })).toBeVisible();
});

test('keyboard only: arrows + space lift threads', async ({ page }) => {
  await page.goto('/?user=finn');
  await page.getByRole('button', { name: 'Weave' }).click();
  await page.getByRole('button', { name: 'Treadle A, shaft 1, down' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Treadle A, shaft 2, lifted' })).toBeFocused();
});

test('high-contrast mode still passes axe', async ({ page }) => {
  await page.goto('/?user=gus');
  await page.getByRole('button', { name: 'Contrast' }).click();
  await page.getByRole('button', { name: 'Weave' }).click();
  expect(await seriousViolations(page)).toEqual([]);
});
