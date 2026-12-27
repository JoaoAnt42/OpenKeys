import { expect, test, type Page } from '@playwright/test';
import { drop, goTo, openApp, openVersion, setSettings, summary } from './helpers';
import { phoneLandscape, phonePortrait, PORTRAIT } from './phone';

const ODE_WORDS =
  'Freu-de, schö-ner Göt-ter-fun-ken, Toch-ter aus E-ly-si-um, wir be-tre-ten feu-er-trun-ken, Himm-li-sche, dein Hei-lig-tum! Dei-ne Zau-ber bin-den_ wie-der, was die_ Mo-de streng ge-teilt; al-le Men-schen wer-den Brü-der, wo dein sanf-ter Flü-gel weilt.';
const SYLLABLES = ODE_WORDS.split(/[\s\-_]+/).filter(Boolean);
const DESKTOP = { width: 1280, height: 800 };

const sheetIsDrawn = async (page: Page) => {
  await expect(page.locator('.sheet-wrap .osmd-host g.staffline').first()).toBeAttached({ timeout: 15_000 });
  await expect.poll(() => page.locator('.osmd-host + svg rect[rx]').count()).toBeGreaterThan(0);
};

async function openWithNames(page: Page, scoreId: string) {
  await openApp(page);
  await setSettings(page, { noteNames: 'on' });
  await openVersion(page, scoreId);
  await sheetIsDrawn(page);
}

const openOde = (page: Page) => openWithNames(page, 'builtin-ode-full');

async function importAndPractise(page: Page, path: string) {
  await drop(page, { path, type: 'application/xml' });
  await summary(page).getByRole('button', { name: 'Save and practise' }).click();
  await sheetIsDrawn(page);
}

const engraving = (page: Page, sung = SYLLABLES) =>
  page.locator('.sheet-wrap').evaluate((wrap, syllables) => {
    const all = (selector: string) => [...wrap.querySelectorAll(selector)];
    const box = (e: Element) => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return { text: e.textContent!.trim(), left, top, right, bottom };
    };
    const staff = all('.osmd-host .vf-measure:first-of-type > path').slice(0, 5).map((line) => box(line).top);
    return {
      lyrics: all('.osmd-host svg .lyrics text').map(box),
      hyphens: all('.osmd-host svg .dash text').map(box),
      staffHeight: Math.max(...staff) - Math.min(...staff),
      lineEnds: all('.osmd-host g.staffline').map((s) => Math.max(...[...s.querySelectorAll('.vf-measure:has(.vf-stavenote) > path')].map((line) => box(line).right))),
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

const touching = (words: Box[]) =>
  words.flatMap((a) =>
    words
      .filter((b) => b !== a && b.left >= a.left && b.left <= a.right && Math.abs(b.top - a.top) < (a.bottom - a.top) / 2)
      .map((b) => `${a.text} touches ${b.text}`),
  );

const strayHyphens = ({ hyphens, lineEnds, staffTops }: { hyphens: Box[]; lineEnds: number[]; staffTops: number[] }) =>
  hyphens.flatMap((h) => {
    const end = lineEnds[staffTops.filter((top) => top < h.top).length - 1];
    return h.right >= end ? [`hyphen up to ${h.right.toFixed(1)}, bar line at ${end.toFixed(1)}`] : [];
  });

const sizes = async (page: Page) => {
  const { lyrics, staffHeight } = await engraving(page);
  const wordHeight = lyrics[0].bottom - lyrics[0].top;
  return { wordHeight, staffHeight, wordsToStaff: wordHeight / staffHeight };
};

const hideWords = async (page: Page) => {
  await setSettings(page, { showLyrics: false });
  await expect.poll(async () => (await engraving(page)).lyrics.length).toBe(0);
  await sheetIsDrawn(page);
};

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

  test('Malhão on a phone held sideways gets smaller words and keeps the size of its notes', async ({ page }) => {
    await openOde(page);
    const full = await sizes(page);
    await openWithNames(page, 'builtin-malhao-full');
    const shown = await sizes(page);
    expect(shown.wordsToStaff).toBeLessThan(full.wordsToStaff * 0.9);

    await hideWords(page);
    await expect.poll(async () => (await engraving(page)).staffHeight).toBeCloseTo(shown.staffHeight, 1);
  });
});

for (const { song, id, count, staff, screen, held } of [
  { song: 'Malhão', id: 'malhao', count: 50, staff: 40, screen: phoneLandscape, held: 'sideways' },
  { song: 'Malhão', id: 'malhao', count: 50, staff: 29.4, screen: { ...phoneLandscape, viewport: { width: 568, height: 320 } }, held: 'sideways, on a small one' },
  { song: 'Ó rama', id: 'oRama', count: 64, staff: 38.5, screen: { ...phoneLandscape, viewport: { width: 580, height: 320 } }, held: 'sideways, on a small one' },
  { song: 'Malhão', id: 'malhao', count: 50, staff: 38, screen: phonePortrait, held: 'upright' },
  { song: 'Old MacDonald', id: 'oldMacDonald', count: 59, staff: 40, screen: phonePortrait, held: 'upright' },
  { song: 'Machadinha', id: 'machadinha', count: 88, staff: 40, screen: phonePortrait, held: 'upright' },
  { song: 'Josezito', id: 'josezito', count: 84, staff: 40, screen: phonePortrait, held: 'upright' },
]) {
  test.describe(() => {
    test.use(screen);

    test(`the words of ${song} stay apart and readable on a phone held ${held}, with a staff ${staff} px high`, async ({ page }) => {
      await openWithNames(page, `builtin-${id}-full`);
      await expect.poll(async () => (await engraving(page)).lyrics.length).toBe(count);
      const sheet = await engraving(page);
      const { lyrics, pills, staffHeight } = sheet;
      expect(touching(lyrics)).toEqual([]);
      expect(overlaps(lyrics, pills)).toEqual([]);
      expect(lyrics.filter((w) => w.bottom - w.top < 10)).toEqual([]);
      expect(staffHeight).toBeCloseTo(staff, 0);
      expect(strayHyphens(sheet)).toEqual([]);
    });
  });
}

test.describe(() => {
  test.use(phonePortrait);

  test('going from a narrow to a wide screen brings the words and notes back to full size', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openWithNames(page, 'builtin-malhao-full');
    const fresh = await sizes(page);

    await page.setViewportSize(PORTRAIT);
    await openWithNames(page, 'builtin-malhao-full');
    const narrow = await sizes(page);
    expect(narrow.wordHeight).toBeLessThan(fresh.wordHeight * 0.9);

    await page.setViewportSize(DESKTOP);
    await expect.poll(async () => (await sizes(page)).wordHeight).toBeCloseTo(fresh.wordHeight, 1);
    await expect.poll(async () => (await sizes(page)).staffHeight).toBeCloseTo(fresh.staffHeight, 1);
    await expect(page.locator('.osmd-host img[id^="cursorImg"]')).toBeVisible();
  });
});

test.describe(() => {
  test.use({ viewport: DESKTOP });

  test('a song whose words fit keeps them full size, with no hyphen on or past the last bar line', async ({ page }) => {
    await openOde(page);
    const full = await sizes(page);
    await openWithNames(page, 'builtin-machadinha-full');
    const { wordsToStaff } = await sizes(page);
    expect(wordsToStaff).toBeCloseTo(full.wordsToStaff, 2);
    expect(wordsToStaff).toBeGreaterThan(0.5);

    const sheet = await engraving(page);
    expect(sheet.hyphens.length).toBeGreaterThan(0);
    expect(strayHyphens(sheet)).toEqual([]);
  });

  test('two voices that sing the same words together keep them full size', async ({ page }) => {
    await openApp(page);
    await setSettings(page, { noteNames: 'on' });
    await importAndPractise(page, 'tests/fixtures/scores/two-voices.musicxml');
    expect((await sizes(page)).wordsToStaff).toBeGreaterThan(0.5);
  });

  test('an imported score that changes key at the end of a line has no hyphen past the last bar line', async ({ page }) => {
    await openOde(page);
    await importAndPractise(page, 'tests/fixtures/scores/key-changes.musicxml');
    await expect.poll(async () => (await engraving(page)).lyrics.length).toBe(32);
    const sheet = await engraving(page);
    expect(sheet.hyphens.length).toBeGreaterThan(0);
    expect(strayHyphens(sheet)).toEqual([]);
  });
});

test.describe(() => {
  test.use(phonePortrait);

  test('words too long to ever separate get smaller, and the notes stay full size', async ({ page }) => {
    await openOde(page);
    const full = await sizes(page);
    await importAndPractise(page, 'tests/fixtures/scores/long-words.musicxml');
    await expect.poll(async () => (await engraving(page)).lyrics.map((w) => w.text)).toContain('Strengthlessness');
    const shown = await sizes(page);
    expect(touching((await engraving(page)).lyrics)).not.toEqual([]);
    expect(shown.wordsToStaff).toBeLessThan(full.wordsToStaff * 0.9);

    await hideWords(page);
    await expect.poll(async () => (await engraving(page)).staffHeight).toBeCloseTo(shown.staffHeight, 1);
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
  await openOde(page);
  const full = await sizes(page);
  await importAndPractise(page, 'tests/fixtures/scores/two-verses.musicxml');
  await expect.poll(() => wordCount(page, verses)).toBe(verses.length);
  await expect.poll(async () => (await engraving(page)).pills.length).toBe(3);
  const { words, pills } = await engraving(page, verses);
  expect(overlaps(words, pills)).toEqual([]);
  const { wordsToStaff } = await sizes(page);
  expect(wordsToStaff).toBeCloseTo(full.wordsToStaff, 2);
  expect(wordsToStaff).toBeGreaterThan(0.5);

  await setSettings(page, { showLyrics: false });
  await expect.poll(() => wordCount(page, verses)).toBe(0);
  await sheetIsDrawn(page);
});
