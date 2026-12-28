import { test, expect, type Page } from '@playwright/test';
import type { Score } from '../src/core/types';
import { BUILT_IN_COUNT, goTo, levelSongs, nav, openApp, openLevels, openLibrary, put, toolbar } from './helpers';

const SONGS_PER_LEVEL = [6, 6, 12, 10, 0, 2, 2, 1, 2, 2];

const main = (page: Page) => page.getByRole('main');
const level = (page: Page, n: number) => main(page).getByRole('button', { name: new RegExp(`^Level ${n}\\b`) });
const levels = (page: Page) => main(page).getByRole('button', { name: /^Level \d+\b/ });
const cards = (page: Page) => main(page).locator('.card');
const card = (page: Page, title: string) => main(page).locator('.card', { has: page.getByRole('heading', { name: title, exact: true }) });
const filter = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });

const imported = (id: string, title: string) => {
  const score: Score = {
    id,
    title,
    source: 'json',
    tempoMap: [{ beat: 0, bpm: 120 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: [{ index: 0, startBeat: 0, lengthBeats: 4 }],
    notes: [60, 62, 64, 65].map((midi, beat) => ({ id: `n${beat}`, midi, startBeat: beat, durationBeats: 1, hand: 'R', measure: 0 })),
  };
  return { id, title, builtIn: 0, addedAt: 1000, difficulty: 3, score };
};

const best = (scoreId: string, score: number) => ({
  scoreId,
  scoreTitle: scoreId,
  startedAt: Date.now(),
  durationSec: 30,
  mode: 'playalong',
  hands: 'both',
  tempoFactor: 1,
  source: 'virtual',
  accuracy: 0.9,
  timing: 0.8,
  dynamics: null,
  notesPlayed: 30,
  score,
  counts: true,
});

test('AC3 levels 1 to 10 show closed with their song counts, and one opens and closes by mouse and keyboard', async ({ page }) => {
  await openLibrary(page);
  const rows = main(page).getByRole('heading', { level: 2 }).getByRole('button');
  await expect(rows).toHaveCount(10);
  for (const [i, count] of SONGS_PER_LEVEL.entries()) {
    const held = count === 0 ? 'No songs yet' : count === 1 ? '1 song' : `${count} songs`;
    await expect(rows.nth(i)).toHaveAccessibleName(new RegExp(`^Level ${i + 1}\\b.*\\b${held}\\b`));
    if (count) await expect(rows.nth(i)).toHaveAttribute('aria-expanded', 'false');
  }
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByRole('slider', { name: /^Max difficulty/ })).toHaveCount(0);

  await level(page, 1).click();
  await expect(level(page, 1)).toHaveAttribute('aria-expanded', 'true');
  await expect(levelSongs(page, 1).locator('.card')).toHaveCount(6);
  await expect(cards(page)).toHaveCount(6);
  await level(page, 1).click();
  await expect(level(page, 1)).toHaveAttribute('aria-expanded', 'false');
  await expect(cards(page)).toHaveCount(0);

  await level(page, 2).focus();
  await page.keyboard.press('Enter');
  await expect(level(page, 2)).toHaveAttribute('aria-expanded', 'true');
  await expect(levelSongs(page, 2).locator('.card')).toHaveCount(6);
  await page.keyboard.press('Enter');
  await expect(level(page, 2)).toHaveAttribute('aria-expanded', 'false');
  await expect(cards(page)).toHaveCount(0);
});

test('AC4 a level with no songs says so and cannot be opened', async ({ page }) => {
  await openLibrary(page);

  await expect(level(page, 5)).toContainText('No songs yet');
  await expect(level(page, 5)).toBeDisabled();
});

test('AC5 each built-in song and import shows its best score, or that it has none', async ({ page }) => {
  await openApp(page);
  await put(page, 'scores', [imported('played', 'Played tune'), imported('unplayed', 'Unplayed tune')]);
  await put(page, 'sessions', [best('played', 65), best('builtin-ode-full', 92), best('builtin-mary-easy', 77)]);
  await goTo(page, 'library');
  const bestLine = (title: string) => card(page, title).getByText(/^(Best:|No best)/);

  await expect(bestLine('Played tune')).toHaveText('Best: 65');
  await expect(bestLine('Unplayed tune')).toHaveText('No best score yet');
  await openLevels(page);
  await expect(bestLine('Ode to Joy')).toHaveText('Best: 92');
  await expect(bestLine('Mary Had a Little Lamb')).toHaveText('Best: 77');
  await expect(bestLine('Für Elise')).toHaveText('No best score yet');
  await expect(cards(page)).toHaveCount(BUILT_IN_COUNT + 2);
  await expect(cards(page).getByText(/^(Best: \d+|No best score yet)$/)).toHaveCount(BUILT_IN_COUNT + 2);
  await expect(cards(page).getByText(/\/10$/)).toHaveCount(2);
  for (const title of ['Played tune', 'Unplayed tune']) await expect(card(page, title).getByText(/\/10$/)).toBeVisible();
});

test('AC6 a search opens only the levels with matches and then restores them, and My imports shows no levels', async ({ page }) => {
  await openApp(page);
  await put(page, 'scores', [imported('played', 'Played tune')]);
  await goTo(page, 'library');
  const importsHeading = main(page).getByRole('heading', { level: 2, name: 'My imports' });
  const search = main(page).getByRole('searchbox', { name: 'Search' });
  await expect(main(page).getByRole('heading', { level: 2 }).first()).toHaveText('My imports');
  await level(page, 2).click();

  await search.fill('Beethoven');
  await expect(levels(page)).toHaveText([/^Level 4/, /^Level 10/]);
  for (const [n, title] of [
    [4, 'Ode to Joy'],
    [10, 'Für Elise'],
  ] as const) {
    await expect(level(page, n)).toHaveAttribute('aria-expanded', 'true');
    await expect(level(page, n)).toBeDisabled();
    await expect(levelSongs(page, n).getByRole('heading', { level: 3 })).toHaveText([title]);
  }
  await expect(cards(page)).toHaveCount(2);

  await search.fill('');
  await expect(levels(page)).toHaveCount(10);
  await expect(level(page, 2)).toHaveAttribute('aria-expanded', 'true');
  for (const n of [4, 10]) {
    await expect(level(page, n)).toHaveAttribute('aria-expanded', 'false');
    await expect(level(page, n)).toBeEnabled();
  }

  await search.fill('zzzz');
  await expect(main(page).getByText('Nothing matches. Try clearing the search.')).toBeVisible();
  await expect(levels(page)).toHaveCount(0);
  await search.fill('');

  await filter(page, 'My imports').click();
  await expect(card(page, 'Played tune')).toBeVisible();
  await expect(levels(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);

  await filter(page, 'Built-in').click();
  await expect(levels(page)).toHaveCount(10);
  await expect(importsHeading).toHaveCount(0);
  await expect(card(page, 'Played tune')).toHaveCount(0);
});

test('AC7 opened levels stay open after practising a song and going back, until a reload', async ({ page }) => {
  await openLibrary(page);
  await level(page, 4).click();
  await card(page, 'Ode to Joy').getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(toolbar(page)).toBeVisible();
  await page.waitForTimeout(200);
  await page.goBack();

  await expect(level(page, 4)).toHaveAttribute('aria-expanded', 'true');
  await expect(card(page, 'Ode to Joy')).toBeVisible();
  await expect(level(page, 1)).toHaveAttribute('aria-expanded', 'false');

  await page.reload();
  await nav(page, 'Library').click();
  await expect(level(page, 4)).toHaveAttribute('aria-expanded', 'false');
});
