import { test, expect, type Page } from '@playwright/test';
import { openApp, setSettings } from './helpers';

type OK = {
  runtime: { bus: { push: (e: object) => void }; engine: { now: () => number; player: { timeline: { timeAt: (b: number) => number } } } };
  useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void; score: { notes: { midi: number; startBeat: number; hand: string }[] } } };
};

/** Plays every note of the current score perfectly by injecting events (wait or play-along). */
async function playPerfectly(page: Page, mode: 'wait' | 'playalong') {
  await page.evaluate(async (m) => {
    const ok = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const notes = [...ok.useApp.getState().score.notes].filter((n) => n.hand !== 'L').sort((a, b) => a.startBeat - b.startBeat);
    const eng = ok.runtime.engine;
    await new Promise((r) => setTimeout(r, 300));
    for (const n of notes) {
      let t = eng.now();
      if (m === 'playalong') {
        t = eng.player.timeline.timeAt(n.startBeat);
        const wait = (t - eng.now()) * 1000;
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      } else await new Promise((r) => setTimeout(r, 30));
      ok.runtime.bus.push({ kind: 'noteOn', midi: n.midi, time: t, velocity: 0.6, confidence: 1, source: 'virtual' });
      ok.runtime.bus.push({ kind: 'noteOff', midi: n.midi, time: t + (m === 'wait' ? 4 : 0.2), velocity: 0, confidence: 1, source: 'virtual' });
    }
  }, mode);
}

async function nav(page: Page, name: RegExp) {
  const menu = page.getByRole('toolbar', { name: 'Practice controls' }).getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
}

test('a new user completes lessons 1 to 3 with tracked progress', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual', countInBars: 0, onboarded: true }));
  for (const [n, mode] of [
    [1, 'wait'],
    [2, 'wait'],
    [3, 'playalong'],
  ] as const) {
    await nav(page, /Course/);
    const node = page.locator('.lesson-node').nth(n - 1);
    await expect(node).toContainText('Next');
    await node.getByRole('button').click();
    await page.getByRole('button', { name: 'Play the piece' }).click();
    await page.getByRole('button', { name: /Start/ }).click();
    await playPerfectly(page, mode);
    if (mode === 'playalong') await page.waitForTimeout(500);
    const results = page.getByRole('dialog', { name: 'Take results' });
    await expect(results).toBeVisible({ timeout: 20_000 });
    await expect(results).toContainText('Excellent');
  }
  await nav(page, /Course/);
  await expect(page.locator('.lesson-node').nth(3)).toContainText('Next');
  await expect(page.locator('.lesson-node.done')).toHaveCount(3);
  await nav(page, /Progress/);
  await expect(page.getByText('takes logged')).toBeVisible();
  await expect(page.locator('.big-number').nth(3)).toHaveText('3');
});

test('a lesson opens at its top, and Back from an exercise returns to its exercises', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await openApp(page);
  await setSettings(page, { onboarded: true });
  await nav(page, /Course/);
  const main = page.locator('.main');
  const last = page.locator('.lesson-node').last();
  await expect(last).toBeVisible();
  await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  expect(await main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await last.getByRole('button').click();
  const heading = page.getByRole('heading', { level: 1, name: 'Lesson 7: Repertoire' });
  await expect(heading).toBeInViewport();

  const practise = page.getByRole('button', { name: 'Practise' }).first();
  await practise.click();
  await expect(page.getByRole('button', { name: /Start/ })).toBeVisible();
  await page.goBack();
  await expect(heading).toBeAttached();
  await expect(page.getByRole('heading', { name: 'Exercises' })).toBeInViewport();
  await expect(practise).toBeInViewport();

  await nav(page, /Course/);
  await expect(page.locator('.lesson-node')).toHaveCount(7);
  await expect(heading).toHaveCount(0);
});

test('Back from another screen opens the lesson at its top, and a card marked just before a reload stays read', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await openApp(page);
  await setSettings(page, { onboarded: true });
  await nav(page, /Course/);
  await page.locator('.lesson-node').first().getByRole('button').click();
  const heading = page.getByRole('heading', { level: 1, name: 'Lesson 1: Getting to know the keyboard' });
  await expect(heading).toBeInViewport();
  await nav(page, /Drills/);
  await expect(page.getByRole('heading', { level: 1, name: 'Drills' })).toBeVisible();
  await page.goBack();
  await expect(heading).toBeInViewport();

  await page.getByRole('button', { name: 'Mark as read' }).first().click();
  await expect(page.getByRole('button', { name: 'Mark as unread' })).toBeVisible();
  await page.reload();
  await nav(page, /Course/);
  await expect(page.locator('.lesson-node').first()).toContainText('1 of 6 cards read');
});
