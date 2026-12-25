import { test, expect, type Locator, type Page } from '@playwright/test';
import type { Score, ScoreNote } from '../src/core/types';
import { openLibrary } from './library';

type OK = {
  runtime: { engine: { player: { playing: boolean } } | null };
  useApp: { getState: () => { settingsLoaded: boolean; pendingImport: Score | null; updateSettings: (p: object) => void; set: (p: object) => void } };
};

test.use({ serviceWorkers: 'block' });

function recording(): Score {
  const note = (hand: 'L' | 'R', midi: number, startBeat: number, durationBeats: number): ScoreNote => ({
    id: `${hand}${startBeat}`,
    midi,
    startBeat,
    durationBeats,
    measure: Math.floor(startBeat / 4),
    hand,
    velocity: 0.6,
  });
  return {
    id: 'recorded-take',
    title: 'Recorded take',
    source: 'json',
    tempoMap: [{ beat: 0, bpm: 120 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: [0, 1, 2].map((index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: [
      ...[60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 72].map((midi, i) => note('R', midi, i, 1)),
      ...[48, 43, 48, 43, 48, 43].map((midi, i) => note('L', midi, i * 2, 2)),
    ],
    tags: ['recording'],
  };
}

async function openSummary(page: Page) {
  await openLibrary(page);
  await page.getByRole('button', { name: 'My imports' }).click();
  await page.evaluate((score) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().set({ pendingImport: score }), recording());
  const summary = page.getByRole('dialog', { name: 'Import summary' });
  await expect(summary).toBeVisible();
  return summary;
}

const playing = (page: Page) => page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.engine?.player.playing ?? false);

test('recording summary: Listen plays it and Stop stops it, without saving', async ({ page }) => {
  const summary = await openSummary(page);
  await summary.getByRole('button', { name: 'Listen', exact: true }).click();
  const stop = summary.getByRole('button', { name: 'Stop', exact: true });
  await expect(stop).toBeVisible();
  await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
  await stop.click();
  await expect(summary.getByRole('button', { name: 'Listen', exact: true })).toBeVisible();
  await expect.poll(() => playing(page)).toBe(false);
  await summary.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.waitForTimeout(500);
  await expect(page.locator('.card')).toHaveCount(0);
});

test('recording summary: beats per bar moves the bars of the saved piece', async ({ page }) => {
  const summary = await openSummary(page);
  await expect(summary).toContainText('3 bars');
  await expect(summary.getByLabel(/Hand split point/)).toBeVisible();
  await summary.getByLabel('Beats per bar').selectOption('2');
  await summary.getByRole('button', { name: 'Add section' }).click();
  await expect(summary.getByLabel('To bar')).toHaveValue('6');
  await summary.getByLabel('Beats per bar').selectOption('3');
  await expect(summary.getByLabel('To bar')).toHaveValue('4');
  await expect(summary).toContainText('4 bars');
  await summary.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(summary).toBeHidden();
  await page.locator('.card', { hasText: 'Recorded take' }).getByRole('button', { name: 'Edit' }).click();
  await expect(summary).toBeVisible();
  const saved = await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().pendingImport!);
  expect(saved.timeSignatures).toEqual([{ beat: 0, numerator: 3, denominator: 4 }]);
  expect(saved.measures.map((m) => [m.startBeat, m.lengthBeats])).toEqual([
    [0, 3],
    [3, 3],
    [6, 3],
    [9, 3],
  ]);
  expect(saved.notes.map((n) => n.measure)).toEqual(saved.notes.map((n) => Math.floor(n.startBeat / 3)));
  expect(saved.tags ?? []).not.toContain('recording');
});

for (const [action, act] of [
  ['changing the tempo', (summary: Locator) => summary.getByLabel('Written tempo (bpm)').fill('90')],
  ['Cancel', (summary: Locator) => summary.getByRole('button', { name: 'Cancel', exact: true }).click()],
  ['Save', (summary: Locator) => summary.getByRole('button', { name: 'Save', exact: true }).click()],
] as const) {
  test(`recording summary: ${action} stops the playback`, async ({ page }) => {
    const summary = await openSummary(page);
    await summary.getByRole('button', { name: 'Listen', exact: true }).click();
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
    await act(summary);
    await expect.poll(() => playing(page), { timeout: 2000 }).toBe(false);
  });
}

test('recording summary: Listen leaves a running practice take alone', async ({ page }) => {
  await openLibrary(page);
  await page.locator('.card', { hasText: 'Ode to Joy' }).getByRole('button', { name: 'Right hand' }).click();
  await page.getByRole('button', { name: 'Play along', exact: true }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
  await page.evaluate((score) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().set({ pendingImport: score }), recording());
  await page.getByRole('dialog', { name: 'Import summary' }).getByRole('button', { name: 'Listen', exact: true }).click();
  await expect(page.locator('.toasts')).toContainText('Stop your practice take first.');
  expect(await playing(page)).toBe(true);
});
