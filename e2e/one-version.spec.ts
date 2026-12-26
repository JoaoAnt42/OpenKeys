import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import type { Hand, Score, ScoreNote } from '../src/core/types';
import { goTo, nav, openLibrary, openVersion, put, summary, toolbar, toolbarButton, type OK } from './helpers';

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
const RIGHT_ONLY = piece('right-only', 'Right only', [72, 74, 76, 77, 79, 81, 72], []);
const LEFT_ONLY = piece('left-only', 'Left only', [], [[0, 48], [4, 43]]);
const TUNE = piece('split-tune', 'Split tune', [64, 62, 60, 55, 57, 60, 65, 67], []);
const SPLIT_TUNE: Score = { ...TUNE, notes: TUNE.notes.map((n) => ({ ...n, hand: n.midi === 55 ? 'L' : 'R' })) };
const CARD_BUTTONS = ['Practise', 'Edit', 'Export', 'Delete'];
const BUILT_IN_COUNT = 24;

const card = (page: Page, title: string) => page.locator('.card', { has: page.getByRole('heading', { name: title, exact: true }) });
const ratings = (page: Page) => page.locator('.card').getByText(/\/10$/);
const pieceName = (page: Page) => page.locator('.piece-name');
const sidebarPiece = (page: Page, group: 'My music' | 'Built-in', title: string) =>
  page.getByRole('navigation', { name: 'Pieces' }).getByRole('group', { name: group, exact: true }).getByRole('button', { name: title, exact: true });

async function practise(page: Page, title: string) {
  await goTo(page, 'library');
  const button = card(page, title).getByRole('button', { name: 'Practise', exact: true });
  await expect(button).toBeVisible();
  await button.click();
}

async function reviewFromToday(page: Page, title: string) {
  await goTo(page, 'today');
  await page.locator('.row', { hasText: `${title} · bar` }).getByRole('button', { name: 'Practise' }).click();
}

const reviewRow = (scoreId: string, scoreTitle: string) => ({
  id: `${scoreId}:0-0`,
  scoreId,
  scoreTitle,
  startMeasure: 0,
  endMeasure: 0,
  tempoFactor: 0.7,
  easiness: 2.5,
  interval: 0,
  repetitions: 0,
  due: 1,
  createdAt: 1,
});

async function chooseFile(page: Page, score: Score) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a file' }).click();
  await (await chooser).setFiles({
    name: `${score.id}.openkeys.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'openkeys-score', version: 1, score })),
  });
}

async function saveInDialog(page: Page) {
  await summary(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(summary(page)).toBeHidden();
}

async function importPiece(page: Page, score: Score) {
  await chooseFile(page, score);
  await saveInDialog(page);
  await expect(card(page, score.title)).toBeVisible();
}

async function exportedScore(page: Page, title: string) {
  const download = page.waitForEvent('download');
  await card(page, title).getByRole('button', { name: 'Export' }).click();
  const file = await readFile(await (await download).path(), 'utf8');
  return (JSON.parse(file) as { score: Score }).score;
}

async function openedScore(page: Page) {
  await expect(toolbar(page)).toBeVisible();
  return page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().score as unknown as Score);
}

function expectAsImported(score: Score, imported: Score) {
  expect(score.id).toBe(imported.id);
  expect(score.notes).toEqual(imported.notes);
  expect(score).not.toHaveProperty('level');
  expect(score).not.toHaveProperty('variant');
}

async function expectHands(page: Page, hands: 'Left' | 'Right' | 'Both') {
  await expect(toolbar(page).getByRole('group', { name: 'Hands' }).getByRole('button', { name: hands, exact: true })).toHaveAttribute('aria-pressed', 'true');
}

test('AC1 each song has one Practise button and one difficulty number', async ({ page }) => {
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);

  await expect(card(page, SIX_KEYS.title).getByRole('button')).toHaveText(CARD_BUTTONS);
  await expect(card(page, 'Ode to Joy').getByRole('button')).toHaveText(['Practise']);
  await expect(page.locator('.card').getByRole('button', { name: 'Practise', exact: true })).toHaveCount(BUILT_IN_COUNT + 1);
  await expect(ratings(page)).toHaveText(Array<RegExp>(BUILT_IN_COUNT + 1).fill(/^\d+\/10$/));
  await expect(card(page, 'Ode to Joy').getByText(/\/10$/)).toHaveText('5/10');
});

test('AC2 AC5 an imported piece opens as imported with both hands from the sidebar, the library and Today', async ({ page }) => {
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);
  await put(page, 'reviews', [reviewRow(SIX_KEYS.id, SIX_KEYS.title)]);
  const ways = [
    () => sidebarPiece(page, 'My music', SIX_KEYS.title).click(),
    () => practise(page, SIX_KEYS.title),
    () => openVersion(page, SIX_KEYS.id),
    () => reviewFromToday(page, SIX_KEYS.title),
    () => sidebarPiece(page, 'My music', SIX_KEYS.title).click(),
  ];

  for (const open of ways) {
    await goTo(page, 'library');
    await open();
    expectAsImported(await openedScore(page), SIX_KEYS);
    await expectHands(page, 'Both');
    await expect(pieceName(page)).toHaveText(SIX_KEYS.title);
  }
});

test('AC3 AC4 AC5 a built-in song opens its full or two-hand version with both hands, also when returning to it', async ({ page }) => {
  await openLibrary(page);
  for (const [title, id] of [
    ['Ode to Joy', 'builtin-ode-full'],
    ['Mary Had a Little Lamb', 'builtin-mary-easy'],
  ]) {
    const fromSidebar = () => sidebarPiece(page, 'Built-in', title).click();
    for (const open of [fromSidebar, () => practise(page, title), () => openVersion(page, id), fromSidebar]) {
      await goTo(page, 'library');
      await open();
      expect((await openedScore(page)).id).toBe(id);
      await expectHands(page, 'Both');
      await expect(pieceName(page)).toHaveText(title);
    }
    await goTo(page, 'today');
    const continueCard = page.locator('.card', { has: page.getByRole('heading', { name: 'Continue', exact: true }) });
    await expect(continueCard.locator('div')).toHaveText(title);
  }
});

test('AC6 a piece with notes for one hand opens with that hand', async ({ page }) => {
  await openLibrary(page);
  for (const [score, hands] of [
    [RIGHT_ONLY, 'Right'],
    [LEFT_ONLY, 'Left'],
  ] as const) {
    await goTo(page, 'library');
    await importPiece(page, score);
    await practise(page, score.title);
    expectAsImported(await openedScore(page), score);
    await expectHands(page, hands);
  }
});

test('AC2 AC5 AC6 Save and practise opens the piece as imported', async ({ page }) => {
  await openLibrary(page);
  for (const [score, hands] of [
    [SIX_KEYS, 'Both'],
    [SPLIT_TUNE, 'Both'],
    [RIGHT_ONLY, 'Right'],
  ] as const) {
    await goTo(page, 'library');
    await chooseFile(page, score);
    await summary(page).getByRole('button', { name: 'Save and practise' }).click();
    await expectHands(page, hands);
    expectAsImported(await openedScore(page), score);
    await expect(pieceName(page)).toHaveText(score.title);
  }
});

test('AC7 sorting and the difficulty filter use the version that opens', async ({ page }) => {
  await openLibrary(page);
  await expect(ratings(page)).toHaveText(Array<RegExp>(BUILT_IN_COUNT).fill(/^\d+\/10$/));
  const shown = await ratings(page).allTextContents();
  expect(shown).toEqual([...shown].sort((a, b) => parseInt(a) - parseInt(b)));

  const maxDifficulty = page.getByRole('slider', { name: /^Max difficulty/ });
  await maxDifficulty.fill('2');
  await expect(page.locator('.card')).toHaveCount(0);
  await maxDifficulty.fill('3');
  await expect(ratings(page)).toHaveText(Array<string>(6).fill('3/10'));
  await expect(card(page, 'Mary Had a Little Lamb')).toBeVisible();
  await expect(card(page, 'Ode to Joy')).toHaveCount(0);
});

test('AC8 a lesson opens its own version and hands, and the sidebar then opens the full one', async ({ page }) => {
  await openLibrary(page);
  await nav(page, 'Course').click();
  await page.locator('.lesson-node').nth(3).getByRole('button').click();
  await page.getByRole('button', { name: 'Play the piece' }).click();
  await expect(pieceName(page)).toHaveText('Ode to Joy · Easy (both hands)');
  await expectHands(page, 'Both');
  expect((await openedScore(page)).id).toBe('builtin-ode-easy');

  await goTo(page, 'progress');
  const ode = sidebarPiece(page, 'Built-in', 'Ode to Joy');
  await expect(ode).not.toHaveAttribute('aria-current', 'true');
  await ode.click();
  await expect(pieceName(page)).toHaveText('Ode to Joy');
  expect((await openedScore(page)).id).toBe('builtin-ode-full');
});

test('AC9 a review saved on an old version still opens, and so does Continue on an old level', async ({ page }) => {
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);
  await put(page, 'reviews', [reviewRow('builtin-ode-R', 'Ode to Joy'), reviewRow(`${SIX_KEYS.id}~L3`, SIX_KEYS.title)]);

  await reviewFromToday(page, 'Ode to Joy');
  await expect(pieceName(page)).toHaveText('Ode to Joy · Right hand');
  await expect(toolbarButton(page, 'Loop drill')).toHaveAttribute('aria-pressed', 'true');
  await expectHands(page, 'Right');
  expect((await openedScore(page)).id).toBe('builtin-ode-R');

  await goTo(page, 'library');
  await reviewFromToday(page, SIX_KEYS.title);
  await expect(toolbarButton(page, 'Loop drill')).toHaveAttribute('aria-pressed', 'true');
  expectAsImported(await openedScore(page), SIX_KEYS);
  await expectHands(page, 'Both');

  await openVersion(page, `${SIX_KEYS.id}~L3`);
  expectAsImported(await openedScore(page), SIX_KEYS);
});

test('AC10 Edit, Export and Delete work on the piece as imported', async ({ page }) => {
  await openLibrary(page);
  await importPiece(page, SIX_KEYS);
  await practise(page, SIX_KEYS.title);
  await expect(toolbar(page)).toBeVisible();
  await goTo(page, 'library');

  expectAsImported(await exportedScore(page, SIX_KEYS.title), SIX_KEYS);

  await card(page, SIX_KEYS.title).getByRole('button', { name: 'Edit' }).click();
  await expect(summary(page)).toContainText('C2–A5');
  await expect(summary(page)).toContainText('Both hands');
  await saveInDialog(page);
  await expect(card(page, SIX_KEYS.title).getByRole('button')).toHaveText(CARD_BUTTONS);
  expectAsImported(await exportedScore(page, SIX_KEYS.title), SIX_KEYS);

  page.once('dialog', (dialog) => void dialog.accept());
  await card(page, SIX_KEYS.title).getByRole('button', { name: 'Delete' }).click();
  await expect(card(page, SIX_KEYS.title)).toHaveCount(0);
  await expect(sidebarPiece(page, 'My music', SIX_KEYS.title)).toHaveCount(0);
});
