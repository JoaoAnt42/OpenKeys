import { test, expect, type Page } from '@playwright/test';
import type { Score } from '../src/core/types';
import { BUILT_IN_COUNT, card, goTo, levelRows, levelSongs, nav, openApp, openLevels, openLibrary, put, session, toolbar } from './helpers';

const SONGS_PER_LEVEL = [6, 6, 12, 10, 1, 2, 4, 5, 5, 2];

const main = (page: Page) => page.getByRole('main');
const level = (page: Page, n: number) => main(page).getByRole('button', { name: new RegExp(`^Level ${n}\\b`) });
const cards = (page: Page) => main(page).locator('.card');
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

const best = (scoreId: string, score: number) => session({ scoreId, hands: 'both', score, counts: true });

test('AC3 levels 1 to 10 show closed with their song counts, and one opens and closes by mouse and keyboard', async ({ page }) => {
  await openLibrary(page);
  const rows = main(page).getByRole('heading', { level: 2 }).getByRole('button');
  await expect(rows).toHaveCount(10);
  const counts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const row = rows.nth(i);
    const held = row.locator('.muted');
    await expect(row).toHaveAccessibleName(new RegExp(`^Level ${i + 1}\\b`));
    await expect(held).toHaveText(/^(No songs yet|1 song|([2-9]|[1-9]\d+) songs)$/);
    const count = parseInt(await held.innerText()) || 0;
    counts.push(count);
    if (count) await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(row).toBeEnabled({ enabled: count > 0 });
  }
  expect(counts).toEqual(SONGS_PER_LEVEL);
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByRole('slider', { name: /^Max difficulty/ })).toHaveCount(0);

  await level(page, 1).click();
  await expect(level(page, 1)).toHaveAttribute('aria-expanded', 'true');
  await expect(levelSongs(page, 1).locator('.card')).toHaveCount(counts[0]);
  await expect(cards(page)).toHaveCount(counts[0]);
  await level(page, 1).click();
  await expect(level(page, 1)).toHaveAttribute('aria-expanded', 'false');
  await expect(cards(page)).toHaveCount(0);

  await level(page, 2).focus();
  await page.keyboard.press('Enter');
  await expect(level(page, 2)).toHaveAttribute('aria-expanded', 'true');
  await expect(levelSongs(page, 2).locator('.card')).toHaveCount(counts[1]);
  await page.keyboard.press('Enter');
  await expect(level(page, 2)).toHaveAttribute('aria-expanded', 'false');
  await expect(cards(page)).toHaveCount(0);
});

test.describe('with one built-in song', () => {
  test.use({ baseURL: 'http://localhost:5174' });

  test('AC4 a level with no songs says so and cannot be opened', async ({ page }) => {
    await page.route('**/src/core/content/songs.ts*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: `${await response.text()}\nBUILT_IN_SONGS.splice(1);\n` });
    });
    await openLibrary(page);

    const empty = levelRows(page).filter({ hasText: 'No songs yet' });
    await expect(empty).toHaveCount(9);
    for (const row of await empty.all()) await expect(row).toBeDisabled();
  });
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
  await expect(levelRows(page)).toHaveText([/^Level 4/, /^Level 8/, /^Level 10/]);
  await expect(cards(page)).toHaveCount(3);
  for (const title of ['Ode to Joy', 'Für Elise', 'Moonlight Sonata (1st movement)']) await expect(card(page, title)).toBeVisible();
  await expect(levelSongs(page, 4).getByRole('heading', { name: 'Ode to Joy' })).toBeVisible();
  await expect(levelSongs(page, 10).getByRole('heading', { name: 'Für Elise' })).toBeVisible();
  for (const row of await levelRows(page).all()) {
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(row).toBeDisabled();
  }

  await search.fill('');
  await expect(levelRows(page)).toHaveCount(10);
  await expect(level(page, 2)).toHaveAttribute('aria-expanded', 'true');
  await expect(main(page).getByRole('button', { name: /^Level \d+\b/, expanded: true })).toHaveCount(1);
  for (const n of [4, 10]) await expect(level(page, n)).toBeEnabled();

  await search.fill('zzzz');
  await expect(main(page).getByText('Nothing matches. Try clearing the search.')).toBeVisible();
  await expect(levelRows(page)).toHaveCount(0);
  await search.fill('');

  await filter(page, 'My imports').click();
  await expect(card(page, 'Played tune')).toBeVisible();
  await expect(levelRows(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);

  await filter(page, 'Built-in').click();
  await expect(levelRows(page)).toHaveCount(10);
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
