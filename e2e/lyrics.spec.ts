import { expect, test, type Page } from '@playwright/test';
import { drop, goTo, openApp, openVersion, setSettings, summary } from './helpers';
import { phoneLandscape } from './phone';

const ODE_WORDS =
  'Freu-de, schö-ner Göt-ter-fun-ken, Toch-ter aus E-ly-si-um, wir be-tre-ten feu-er-trun-ken, Himm-li-sche, dein Hei-lig-tum! Dei-ne Zau-ber bin-den_ wie-der, was die_ Mo-de streng ge-teilt; al-le Men-schen wer-den Brü-der, wo dein sanf-ter Flü-gel weilt.';
const SYLLABLES = ODE_WORDS.split(/[\s\-_]+/).filter(Boolean);

const sheetIsDrawn = async (page: Page) => {
  await expect(page.locator('.sheet-wrap .osmd-host g.staffline').first()).toBeAttached({ timeout: 15_000 });
  await expect.poll(() => page.locator('.osmd-host + svg rect[rx]').count()).toBeGreaterThan(0);
};

async function openOde(page: Page) {
  await openApp(page);
  await setSettings(page, { noteNames: 'on' });
  await openVersion(page, 'builtin-ode-full');
  await sheetIsDrawn(page);
}

const engraving = (page: Page, sung = SYLLABLES) =>
  page.locator('.sheet-wrap').evaluate((wrap, syllables) => {
    const all = (selector: string) => [...wrap.querySelectorAll(selector)];
    const box = (e: Element) => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return { text: e.textContent!.trim(), left, top, right, bottom };
    };
    return {
      words: all('.osmd-host svg text').map(box).filter((t) => syllables.includes(t.text)),
      pills: all('.osmd-host + svg rect[rx]').map(box),
      systemTops: all('.osmd-host g.staffline').filter((_, i) => i % 2 === 0).map((s) => box(s).top),
      staffTops: all('.osmd-host g.staffline').map((s) => box(s.querySelector('.vf-measure > path')!).top),
      sheet: box(wrap),
    };
  }, sung);

const wordCount = async (page: Page, sung?: string[]) => (await engraving(page, sung)).words.length;

type Box = { text: string; left: number; top: number; right: number; bottom: number };

const overlaps = (words: Box[], pills: Box[]) =>
  words.flatMap((a, i) =>
    [...pills, ...words.slice(i + 1)]
      .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
      .map((b) => `${a.text} covers ${b.text || 'a note name'}`),
  );

const staffDistance = async (page: Page) => {
  const [upper, lower] = (await engraving(page)).staffTops;
  return lower - upper;
};

test('the words of a song never overlap the note names or each other', async ({ page }) => {
  await openOde(page);
  await expect.poll(() => wordCount(page)).toBe(SYLLABLES.length);
  const { words, pills } = await engraving(page);
  await expect(page.locator('.osmd-host svg text', { hasText: 'Freu' })).toBeVisible();
  expect(overlaps(words, pills)).toEqual([]);
});

test.describe(() => {
  test.use(phoneLandscape);

  test('the words of the first line are readable on a phone held sideways', async ({ page }) => {
    await openOde(page);
    const firstLine = async () => {
      const { words, systemTops, sheet } = await engraving(page);
      return { sheet, words: words.filter((w) => w.top >= systemTops[0] && w.top < (systemTops[1] ?? Infinity)) };
    };
    await expect.poll(async () => (await firstLine()).words.length).toBeGreaterThan(0);
    await expect
      .poll(async () => {
        const { words, sheet } = await firstLine();
        return words.filter((w) => w.bottom - w.top < 10 || w.left < sheet.left - 1 || w.right > sheet.right + 1 || w.top < sheet.top - 1 || w.bottom > sheet.bottom + 1);
      })
      .toEqual([]);
  });
});

test('unticking "Show the words of songs" takes the words and their space off the sheet', async ({ page }) => {
  await openOde(page);
  await expect.poll(() => wordCount(page)).toBe(SYLLABLES.length);
  const withWords = await staffDistance(page);

  await goTo(page, 'settings');
  await page.getByRole('tab', { name: 'Display' }).click();
  const showWords = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Beginner aids' }) })
    .getByRole('checkbox', { name: 'Show the words of songs' });
  await expect(showWords).toBeChecked();
  await showWords.click();
  await expect(showWords).not.toBeChecked();
  await goTo(page, 'practice');
  await sheetIsDrawn(page);

  await expect.poll(() => wordCount(page)).toBe(0);
  expect(await staffDistance(page)).toBeLessThan(withWords);
});

test('both verses of an imported song go below the note names, and go away with the setting', async ({ page }) => {
  const verses = ['Morn', 'ing', 'sun', 'Eve', 'ning', 'moon'];
  await openApp(page);
  await setSettings(page, { noteNames: 'on' });
  await drop(page, { path: 'tests/fixtures/scores/two-verses.musicxml', type: 'application/xml' });
  await summary(page).getByRole('button', { name: 'Save and practise' }).click();
  await sheetIsDrawn(page);
  await expect.poll(() => wordCount(page, verses)).toBe(verses.length);
  const { words, pills } = await engraving(page, verses);
  expect(overlaps(words, pills)).toEqual([]);

  await setSettings(page, { showLyrics: false });
  await expect.poll(() => wordCount(page, verses)).toBe(0);
  await sheetIsDrawn(page);
});
