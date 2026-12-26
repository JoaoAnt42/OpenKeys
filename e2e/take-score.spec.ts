import { test, expect, type Page } from '@playwright/test';
import { goTo, openApp, openOdeRH, openSong, playMoments, toolbar, toolbarButton, type OK } from './helpers';

const SCORE = /^\d{1,3} \/ 100$/;

const takeResults = (page: Page) => page.getByRole('dialog', { name: 'Take results' });
const card = (page: Page, title: string) => page.locator('.card', { hasText: title });

const melody = (page: Page, hand: 'L' | 'R') =>
  page.evaluate(
    (hand) =>
      (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp
        .getState()
        .score.notes.filter((n) => n.hand === hand)
        .map((n) => [n.midi]),
    hand,
  );

const playAlong = (page: Page, count?: number) =>
  page.evaluate(async (count) => {
    const { runtime, useApp } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const { engine, bus } = runtime;
    await new Promise((r) => setTimeout(r, 300));
    for (const n of useApp.getState().score.notes.slice(0, count)) {
      const time = engine.player.timeline.timeAt(n.startBeat);
      const wait = (time - engine.now()) * 1000;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      bus.push({ kind: 'noteOn', midi: n.midi, time, velocity: 0.6, confidence: 1, source: 'virtual' });
      bus.push({ kind: 'noteOff', midi: n.midi, time: time + 0.4, velocity: 0, confidence: 1, source: 'virtual' });
    }
  }, count);

async function startTake(page: Page, mode: 'Wait' | 'Play along') {
  await toolbarButton(page, mode).click();
  await toolbarButton(page, 'Start').click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
}

const session = (patch: object) => ({
  scoreId: 'builtin-ode-R',
  scoreTitle: 'Ode to Joy',
  startedAt: Date.now(),
  durationSec: 30,
  mode: 'playalong',
  hands: 'R',
  tempoFactor: 1,
  source: 'virtual',
  accuracy: 0.9,
  timing: 0.8,
  dynamics: null,
  notesPlayed: 30,
  ...patch,
});

const seedSessions = (page: Page, rows: object[]) =>
  page.evaluate(async (rows) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('openkeys');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('sessions', 'readwrite');
    for (const row of rows) tx.objectStore('sessions').add(row);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, rows);

test('the results lead with the score and the judged parts, with hesitations and no stars', async ({ page }) => {
  await openOdeRH(page);
  const notes = await melody(page, 'R');
  await startTake(page, 'Wait');
  await playMoments(page, notes.slice(0, 8));
  await page.waitForTimeout(1500);
  await playMoments(page, notes.slice(8));
  const results = takeResults(page);
  await expect(results).toBeVisible();

  await expect(results.getByText(SCORE)).toBeVisible();
  const text = (await results.textContent())!;
  expect(text.slice(0, text.search(/\d+ \/ 100/))).not.toMatch(/Notes|Transitions|Held|%/);
  for (const part of ['Notes', 'Transitions', 'Held']) await expect(results.getByText(part, { exact: true }).first()).toBeVisible();
  for (const part of ['Rhythm', 'Dynamics']) await expect(results.getByText(part, { exact: true })).toHaveCount(0);
  const figureOf = (part: string) => results.getByText(part, { exact: true }).first().locator('xpath=preceding-sibling::*[1]');
  for (const part of ['Notes', 'Transitions', 'Held']) await expect(figureOf(part)).toHaveText(/^\d{1,3}%$/);
  await expect(figureOf('Notes')).toHaveText('100%');
  await expect(results.getByText(/^\s*[1-9]\d* hesitations?$/)).toBeVisible();
  await expect(results.getByLabel(/stars/i)).toHaveCount(0);
});

test('a take that cannot be the best score is marked as practice with the reasons', async ({ page }) => {
  test.setTimeout(90_000);
  const results = takeResults(page);
  const practiceLine = results.getByText(/^Practice:/);

  await openSong(page, 'Mary Had a Little Lamb', 'Easy');
  await toolbarButton(page, 'Left').click();
  const leftHand = await melody(page, 'L');
  await startTake(page, 'Wait');
  await playMoments(page, leftHand.slice(0, 2));
  await toolbarButton(page, 'Stop').click();
  await expect(practiceLine).toContainText('stopped before the end');
  await expect(practiceLine).toContainText(/this mode doesn.t count for your best/);
  await expect(practiceLine).toContainText('not the whole piece');
  await expect(practiceLine).not.toContainText('slower than written');

  await openOdeRH(page);
  await toolbar(page).getByRole('slider', { name: 'Tempo percent' }).fill('80');
  await startTake(page, 'Play along');
  await playAlong(page, 3);
  await toolbarButton(page, 'Stop').click();
  await expect(practiceLine).toContainText('slower than written');
  await expect(practiceLine).toContainText('stopped before the end');
  await expect(practiceLine).not.toContainText(/this mode|whole piece/);

  await openOdeRH(page);
  await startTake(page, 'Play along');
  await playAlong(page);
  await expect(results.getByText(SCORE)).toBeVisible({ timeout: 20_000 });
  await expect(practiceLine).toHaveCount(0);
});

test('the library shows the best score of each arrangement, and a practice take leaves it alone', async ({ page }) => {
  await openApp(page);
  await seedSessions(page, [
    session({ score: 71, counts: true }),
    session({ score: 88, counts: true }),
    session({ scoreId: 'builtin-ode-full', score: 92, counts: true }),
    session({ scoreId: 'builtin-ode-full', score: 99, counts: false }),
    session({ scoreId: 'builtin-mary-R', scoreTitle: 'Mary Had a Little Lamb', score: 77, counts: false }),
  ]);
  const best = card(page, 'Ode to Joy').getByText(/^Best:/);
  const expected = /^Best: (Right hand 88 · Full 92|Full 92 · Right hand 88)$/;
  await goTo(page, 'library');
  await expect(best).toHaveText(expected);
  await expect(card(page, 'Mary Had a Little Lamb').getByText(/^Best:/)).toHaveCount(0);

  await openOdeRH(page);
  const notes = await melody(page, 'R');
  await startTake(page, 'Wait');
  await playMoments(page, notes);
  await expect(takeResults(page).getByText(/^(89|9\d|100) \/ 100$/)).toBeVisible();
  await goTo(page, 'library');
  await expect(best).toHaveText(expected);
});

test('the progress table shows a score per take, and a dash for takes saved before scores', async ({ page }) => {
  await openApp(page);
  await seedSessions(page, [session({ scoreTitle: 'Old take', stars: 3 }), session({ scoreTitle: 'New take', score: 77, counts: true })]);
  await goTo(page, 'progress');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  const table = page.getByRole('table');
  await expect(table).toBeVisible();

  const headers = await table.locator('thead th').allTextContents();
  expect(headers).toContain('Score');
  expect(headers).not.toContain('Stars');
  const scoreOf = (piece: string) => table.getByRole('row').filter({ hasText: piece }).locator('td').nth(headers.indexOf('Score'));
  await expect(scoreOf('New take')).toHaveText(/^77( \/ 100)?$/);
  await expect(scoreOf('Old take')).toHaveText('–');
});

test('the library shows where a Full version comes from, only on songs that have one from elsewhere', async ({ page }) => {
  await openApp(page);
  await goTo(page, 'library');

  await expect(card(page, 'The Entertainer')).toContainText('Full: Public-domain composition and Mutopia Project edition');
  await expect(card(page, 'Old MacDonald')).not.toContainText('Full:');
});

test('playing a note colours it on the sheet and leaves the note names as they were drawn', async ({ page }) => {
  await openSong(page, 'Ode to Joy', 'Right hand');
  const names = page.locator('.osmd-host + svg rect');
  await expect(names.first()).toBeAttached();
  await names.first().evaluate((el) => el.setAttribute('data-first-drawn', ''));
  const coloured = page.locator('.osmd-host path[style*="fill"]');
  const before = await coloured.count();

  await page.getByRole('button', { name: /Start/ }).click();
  await page.evaluate(() => {
    const { runtime, useApp } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const midi = useApp.getState().score.notes.find((n) => n.hand === 'R')!.midi;
    runtime.bus.push({ kind: 'noteOn', midi, time: runtime.engine.now(), velocity: 0.7, confidence: 1, source: 'virtual' });
  });

  await expect.poll(() => coloured.count()).toBeGreaterThan(before);
  await expect(page.locator('.osmd-host + svg rect[data-first-drawn]')).toHaveCount(1);
});
