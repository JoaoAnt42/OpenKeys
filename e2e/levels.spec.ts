import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import type { Hand, Level, Score, ScoreNote } from '../src/core/types';
import { openApp, type OK } from './helpers';

type Struck = [startBeat: number, hand: Hand, midi: number];

function piece(id: string, title: string, melody: number[], bass: [startBeat: number, midi: number][]): Score {
  const note = (hand: Hand, startBeat: number, durationBeats: number, midi: number): ScoreNote => ({
    id: `${hand}${startBeat}-${midi}`,
    midi,
    startBeat,
    durationBeats,
    hand,
    measure: Math.floor(startBeat / 4),
  });
  return {
    id,
    title,
    source: 'json',
    tempoMap: [{ beat: 0, bpm: 120 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: [0, 1].map((index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: [...melody.map((midi, beat) => note('R', beat, 1, midi)), ...bass.map(([beat, midi]) => note('L', beat, 4, midi))],
  };
}

const SIX_KEYS = piece('six-keys', 'Six keys', [72, 74, 76, 77, 79, 81, 72], [[0, 36], [0, 40], [0, 43], [0, 48], [4, 43]]);
const FIVE_KEYS = piece('five-keys', 'Five keys', [72, 74, 76, 77, 79, 77, 72], [[0, 48], [4, 43]]);
const ALL_LEVELS = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'];
const MOVED_NOTES = 'Level 1 moves some notes to fit 5 keys.';

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });
const card = (page: Page, title: string) => page.locator('.card', { has: page.getByRole('heading', { name: title, exact: true }) });
const levelButtons = (page: Page, title: string) => card(page, title).getByRole('button', { name: /^Level/ });
const openLevel = (page: Page, title: string, level: Level) => card(page, title).getByRole('button', { name: `Level ${level}`, exact: true }).click();
const summary = (page: Page) => page.getByRole('dialog', { name: 'Import summary' });
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Practice controls' });
const toLibrary = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Library', exact: true }).click();

async function toToday(page: Page) {
  await toLibrary(page);
  await nav(page, 'Today').click();
}

async function openLibrary(page: Page) {
  await openApp(page);
  await nav(page, 'Library').click();
}

async function saveInDialog(page: Page) {
  await summary(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(summary(page)).toBeHidden();
}

async function importPiece(page: Page, score: Score) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a file' }).click();
  await (await chooser).setFiles({
    name: `${score.id}.openkeys.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'openkeys-score', version: 1, score })),
  });
  await saveInDialog(page);
  await expect(card(page, score.title)).toBeVisible();
}

async function openedScore(page: Page) {
  await expect(toolbar(page)).toBeVisible();
  return page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().score as Score);
}

async function expectOpened(page: Page, level: Level, hands: 'Right' | 'Both') {
  expect((await openedScore(page)).level).toBe(level);
  await expect(toolbar(page).getByRole('group', { name: 'Hands' }).getByRole('button', { name: hands, exact: true })).toHaveAttribute('aria-pressed', 'true');
}

async function takeWithMistakes(page: Page, moments: number[][]) {
  await toolbar(page).getByRole('button', { name: 'Start', exact: true }).click();
  await expect(toolbar(page).getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await page.evaluate((moments) => {
    const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const send = (kind: string, midi: number, velocity: number) => runtime.bus.push({ kind, midi, time: runtime.engine.now(), velocity, confidence: 1, source: 'virtual' });
    for (const midis of moments) {
      for (const midi of midis) send('noteOn', midi, 0.6);
      for (const midi of midis) send('noteOff', midi, 0);
    }
  }, moments);
  await toolbar(page).getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Take results' })).toBeVisible();
}

test('an imported piece offers levels 1 to 5, and each opens with its own notes', async ({ page }) => {
  const melody = (midis: number[]) => midis.map((midi, beat): Struck => [beat, 'R', midi]);
  const bass = (...notes: [number, number][]) => notes.map(([beat, midi]): Struck => [beat, 'L', midi]);
  const inOrder = (notes: Struck[]) => [...notes].sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const asWritten = melody([72, 74, 76, 77, 79, 81, 72]);
  const expected: [Level, Struck[]][] = [
    [1, melody([72, 74, 76, 77, 79, 79, 72])],
    [2, asWritten],
    [3, [...asWritten, ...bass([0, 36], [4, 43])]],
    [4, [...asWritten, ...bass([0, 36], [0, 43], [0, 48], [4, 43])]],
    [5, [...asWritten, ...bass([0, 36], [0, 40], [0, 43], [0, 48], [4, 43])]],
  ];
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);

  await expect(card(page, SIX_KEYS.title).getByRole('button')).toHaveText([...ALL_LEVELS, 'Edit', 'Export', 'Delete']);

  for (const [level, notes] of expected) {
    await openLevel(page, SIX_KEYS.title, level);
    const score = await openedScore(page);
    expect(score.level).toBe(level);
    expect(inOrder(score.notes.map((n): Struck => [n.startBeat, n.hand, n.midi]))).toEqual(inOrder(notes));
    await toLibrary(page);
  }
});

test('the card says level 1 moved notes only when it did', async ({ page }) => {
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);
  await importPiece(page, FIVE_KEYS);

  await expect(levelButtons(page, FIVE_KEYS.title)).toHaveText(['Level 1', 'Level 3']);
  await expect(card(page, SIX_KEYS.title).getByText(MOVED_NOTES, { exact: true })).toBeVisible();
  await expect(card(page, FIVE_KEYS.title).getByText(MOVED_NOTES, { exact: true })).toHaveCount(0);
});

test('levels 3 and 4 open with both hands from the library, Continue and a review, and level 5 with the right hand', async ({ page }) => {
  const day = 24 * 60 * 60 * 1000;
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);
  await expect(levelButtons(page, SIX_KEYS.title)).toHaveText(ALL_LEVELS);
  await openLevel(page, SIX_KEYS.title, 5);
  await expectOpened(page, 5, 'Right');
  await toLibrary(page);

  const takes: { level: Level; moments: number[][]; reviewDueAt: number }[] = [
    { level: 3, moments: [[61], [72, 36], [61], [74]], reviewDueAt: Date.now() + 2 * day },
    { level: 4, moments: [[61], [72, 36, 43, 48], [61], [74]], reviewDueAt: Date.now() + 4 * day },
  ];
  for (const { level, moments, reviewDueAt } of takes) {
    await openLevel(page, SIX_KEYS.title, level);
    await expectOpened(page, level, 'Both');
    await takeWithMistakes(page, moments);
    await page.clock.setFixedTime(reviewDueAt);

    await toToday(page);
    await page.getByRole('button', { name: 'Pick up where you left off' }).click();
    await expectOpened(page, level, 'Both');

    await toToday(page);
    await page.locator('.row', { hasText: `${SIX_KEYS.title} (Level ${level})` }).getByRole('button', { name: 'Practise' }).click();
    await expectOpened(page, level, 'Both');
    await toLibrary(page);
  }
});

test('Export and Edit still use the full piece after an easier level was opened', async ({ page }) => {
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);
  await expect(levelButtons(page, SIX_KEYS.title)).toHaveText(ALL_LEVELS);
  await openLevel(page, SIX_KEYS.title, 2);
  expect((await openedScore(page)).level).toBe(2);
  await toLibrary(page);

  const download = page.waitForEvent('download');
  await card(page, SIX_KEYS.title).getByRole('button', { name: 'Export' }).click();
  const { score } = JSON.parse(await readFile(await (await download).path(), 'utf8')) as { score: Score };
  expect(score.id).toBe(SIX_KEYS.id);
  expect(score.notes).toEqual(SIX_KEYS.notes);
  expect(score).not.toHaveProperty('level');
  expect(score).not.toHaveProperty('variant');

  await card(page, SIX_KEYS.title).getByRole('button', { name: 'Edit' }).click();
  await expect(summary(page)).toContainText('C2–A5');
  await expect(summary(page)).toContainText('Both hands');
  await saveInDialog(page);
  await nav(page, 'Today').click();
  await nav(page, 'Library').click();
  await expect(levelButtons(page, SIX_KEYS.title)).toHaveText(ALL_LEVELS);
});
