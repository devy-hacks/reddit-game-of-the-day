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

// Most tests play as a returning weaver. Tests named "fresh profile" start clean
// and get the first-weave tutorial.
test.beforeEach(async ({ page }, info) => {
  if (info.title.startsWith('fresh profile')) return;
  await page.addInitScript(() => localStorage.setItem('loom:flag:onboarded', '1'));
});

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

test('a hint says exactly what to do and still fits a short inline post', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await page.goto('/?user=hana');
  await page.getByRole('button', { name: 'Weave' }).click();
  await page.getByRole('button', { name: /Hint thread/ }).click();
  await expect(page.getByText(/Tap the glowing \? until it shows \d\./)).toBeVisible();
  for (const c of motif.hiddenThreading) {
    for (let i = 0; i <= motif.threading[c]!; i++) {
      await page.getByRole('button', { name: new RegExp(`Column ${c + 1} threading`) }).click();
    }
  }
  await page.getByRole('button', { name: /Hint thread/ }).click();
  await expect(page.getByText(/Lift the glowing peg to fix \d+ squares?\./)).toBeVisible();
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
  await expect(page.getByText('Pick tomorrow’s pattern')).toBeVisible();
  await noPageScroll(page);
  expect(await seriousViolations(page)).toEqual([]);

  // Your week: seven pips, today ringed and woven, and a soft line about tomorrow.
  // (Loom #1 was a Tuesday, so the very first week has six pips.)
  expect(await page.locator('.week-pip').count()).toBeGreaterThanOrEqual(6);
  await expect(page.locator('.week-pip.is-today.woven')).toHaveCount(1);
  await expect(page.locator('.week-next')).toContainText(/Tomorrow: \w+.* · opens in/);
  await page.getByRole('button', { name: 'Get tomorrow’s pattern in your feed' }).click();
  await expect(page.getByText('Joined. Tomorrow’s pattern will be in your feed.')).toBeVisible();
  await expect(page.getByRole('button', { name: /in your feed/ })).toHaveCount(0);
  await noPageScroll(page);

  await page.getByRole('button', { name: /^Vote for / }).first().click();
  await expect(page.getByText('Tomorrow’s pattern, so far')).toBeVisible();
  await expect(page.locator('.vote-choice.mine')).toContainText('100%');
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

test('fresh profile: the practice loom comes first, then today’s loom', async ({ page }) => {
  await page.goto('/?user=hana');
  await page.getByRole('button', { name: 'Weave' }).click();
  const practice = page.getByRole('dialog', { name: 'A quick practice' });
  await expect(practice).toBeVisible();
  await expect(practice.getByText('Each peg lifts a whole block of threads.')).toBeVisible();
  await noPageScroll(page);
  expect(await seriousViolations(page)).toEqual([]);

  await practice.getByRole('button', { name: 'Treadle A, shaft 1, down' }).click();
  await expect(practice.getByText('Now match today’s pattern.')).toBeVisible();
  await expect(practice).toBeHidden();
  // Today is a 4×4 master weave, so treadle D only exists on the real loom.
  await expect(page.getByRole('button', { name: 'Treadle D, shaft 4, down' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: /Weave|Keep weaving/ }).click();
  await expect(page.getByRole('button', { name: 'Treadle D, shaft 4, down' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'A quick practice' })).toHaveCount(0);
});

test('fresh profile: the practice loom fits a short inline post and can be skipped', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await page.goto('/?user=ines');
  await page.getByRole('button', { name: 'Weave' }).click();
  const practice = page.getByRole('dialog', { name: 'A quick practice' });
  await expect(practice.getByRole('button', { name: 'Treadle B, shaft 2, lifted' })).toBeInViewport();
  await noPageScroll(page);
  await practice.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Treadle D, shaft 4, down' })).toBeInViewport();
});

test('fresh profile: a hard day offers an unranked warm-up first', async ({ page }) => {
  await page.goto('/?user=jo');
  await page.getByRole('button', { name: 'New here? Warm up on a gentle one first' }).click();
  await page.getByRole('dialog', { name: 'A quick practice' }).getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Warm-up · Gentle')).toBeVisible();
  await expect(page.getByRole('button', { name: /Hint thread/ })).toHaveCount(0);
  await noPageScroll(page);
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Treadle D, shaft 4, down' })).toBeVisible();
  await expect(page.getByText('#5 · Master weave')).toBeVisible();
});

test('the ? help replays the practice loom without losing your place', async ({ page }) => {
  await page.goto('/?user=kai');
  await page.getByRole('button', { name: 'Weave' }).click();
  await page.getByRole('button', { name: 'Treadle A, shaft 1, down' }).click();
  await page.getByRole('button', { name: 'How Loom works' }).click();
  await page.getByRole('button', { name: 'Show me the practice loom again' }).click();
  const practice = page.getByRole('dialog', { name: 'A quick practice' });
  await expect(practice).toBeVisible();
  await practice.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('button', { name: 'Treadle A, shaft 1, lifted' })).toBeVisible();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('tapping a peg outlines the block of cloth it controls', async ({ page }) => {
    await page.goto('/?user=lia');
    await page.getByRole('button', { name: 'Weave' }).click();
    await page.getByRole('button', { name: 'Treadle A, shaft 1, down' }).tap();
    await expect(page.locator('.cloth-focus.flash rect').first()).toBeAttached();
    // The flash fades on its own (focus may still show its usual outline).
    await expect(page.locator('.cloth-focus.flash')).toHaveCount(0, { timeout: 3000 });
  });

  test('with reduced motion the outline holds still instead of flashing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?user=max');
    await page.getByRole('button', { name: 'Weave' }).click();
    await page.getByRole('button', { name: 'Treadle B, shaft 2, down' }).tap();
    await page.waitForTimeout(1000);
    await expect(page.locator('.cloth-focus.still rect').first()).toBeVisible();
    await expect(page.locator('.cloth-focus.flash')).toHaveCount(0);
  });
});
