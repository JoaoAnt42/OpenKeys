import { expect, test, type Page } from '@playwright/test';
import { openVersion, put } from './helpers';
import { phoneLandscape, phonePortrait } from './phone';

type OK = { useApp: { getState(): { settingsLoaded: boolean; updateSettings(p: object): void } } };

async function openOde(page: Page, settings: object = {}) {
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys?.useApp.getState().settingsLoaded);
  await page.evaluate((s) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ onboarded: true, inputSource: 'virtual', ...s }), settings);
  await openVersion(page, 'builtin-ode-R');
}

test('falling notes share the keyboard geometry and touch the keys', async ({ page }) => {
  await openOde(page);
  const notes = (await page.locator('.falling-wrap canvas').boundingBox())!;
  const keys = (await page.locator('.keyboard .keys').boundingBox())!;
  expect(Math.abs(notes.x - keys.x)).toBeLessThan(0.5);
  expect(Math.abs(notes.width - keys.width)).toBeLessThan(0.5);
  // Nothing but the keyboard's 2px edge between a note and its key.
  expect(keys.y - (notes.y + notes.height)).toBeLessThanOrEqual(2.5);
});

test('a phone shows only the octaves of the piece, with keys wide enough to tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openOde(page);
  const whites = page.locator('.keyboard .key.white');
  expect(await whites.count()).toBeLessThan(20);
  expect((await whites.first().boundingBox())!.width).toBeGreaterThanOrEqual(22);
  await expect(page.locator('.keyboard [data-midi="64"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});

test('a take counts in on screen, hides the options that are fixed, and ends with the next step in view', async ({ page }) => {
  await openOde(page, { countInBars: 1 });
  await page.getByRole('button', { name: 'Play along', exact: true }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  await expect(page.locator('.count-in')).toHaveText(/^[1-4]$/);
  await expect(page.getByRole('button', { name: 'Loop drill' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play along', exact: true })).toBeVisible();
  await expect(page.locator('.count-in')).toHaveText('', { timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /Stop/ }).click();
  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(results).toBeHidden();
  await expect(page.getByRole('button', { name: 'Loop drill' })).toBeVisible();
});

test('free play draws notes rising out of the pressed keys', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Free play/ }).click();
  const canvas = page.getByRole('img', { name: 'Notes you played' });
  const notes = (await canvas.boundingBox())!;
  const keys = (await page.locator('.keyboard').boundingBox())!;
  expect(Math.abs(notes.x - keys.x)).toBeLessThan(0.5);
  expect(Math.abs(notes.y + notes.height - keys.y)).toBeLessThan(0.5);
  const colours = () => canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let blue = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 60 && d[i + 2] > 200) blue++;
    return blue;
  });
  expect(await colours()).toBe(0);
  await page.locator('body').click({ position: { x: 600, y: 90 } });
  await page.keyboard.down('d');
  await expect.poll(colours).toBeGreaterThan(200);
  await page.keyboard.up('d');
});

const whiteKeyFaults = (page: Page) =>
  page.locator('.keyboard .key.white').evaluateAll((keys) => {
    const blackKeys = [...document.querySelectorAll('.keyboard .key.black')].map((k) => k.getBoundingClientRect());
    return keys.flatMap((key) => {
      const name = key.getAttribute('aria-label')!;
      const label = key.querySelector<HTMLElement>('.kname');
      if (!label?.innerText.startsWith(name[0])) return `${name}: no letter`;
      const box = key.getBoundingClientRect();
      const texts = [label, key.querySelector<HTMLElement>('.kbd')].filter((e) => e?.checkVisibility()).map((e) => e!.getBoundingClientRect());
      const outside = texts.some((t) => t.left < box.left - 0.5 || t.right > box.right + 0.5 || t.top < box.top || t.bottom > box.bottom);
      const covered = texts.some((t) => blackKeys.some((b) => b.left < t.right && b.right > t.left && b.bottom > t.top + 1));
      return [outside && `${name}: outside its key`, covered && `${name}: under a black key`].filter(Boolean);
    });
  });

const SCREENS = { 'a computer': {}, 'a phone held upright': phonePortrait, 'a phone held sideways': phoneLandscape };
for (const [screen, use] of Object.entries(SCREENS)) {
  test.describe(() => {
    test.use(use);

    for (const scoreId of ['builtin-ode-R', 'builtin-ode-full', 'builtin-furElise-full']) {
      test(`every white key shows its letter on ${screen}, also once mastered: ${scoreId}`, async ({ page }) => {
        await openOde(page);
        const mastered = Array.from({ length: 200 }, (_, measure) => ({ scoreId, measure, mastery: 1 }));
        await put(page, 'measureStats', mastered);
        await openVersion(page, scoreId);
        await expect(page.locator('.sheet-wrap .osmd-host g.staffline').first()).toBeAttached({ timeout: 15_000 });
        await expect.poll(() => whiteKeyFaults(page)).toEqual([]);
        expect(await page.locator('.keyboard .key.white').count()).toBeGreaterThan(6);
      });
    }
  });
}
