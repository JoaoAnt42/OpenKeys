import { test, expect, type Page, type Route } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ABC, clip, drop, expectNothingSaved, file, gate, holdModel, openLibrary, SLOW, summary, toasts, working, type OK } from './helpers';

const LINK_IMPORT = '**/__link-import';
const LINK = 'https://youtu.be/success0001';
const TITLE = 'Nocturne Op. 9 No. 2 (Frédéric Chopin) – ノクターン';

const youtubeButton = (page: Page) => page.getByRole('button', { name: /YouTube/i });
const linkDialog = (page: Page) => page.getByRole('dialog', { name: 'Paste a YouTube link' });
const linkField = (page: Page) => linkDialog(page).getByRole('textbox', { name: 'YouTube link' });
const importButton = (page: Page) => linkDialog(page).getByRole('button', { name: 'Import', exact: true });
const downloading = (page: Page) => page.getByRole('dialog', { name: 'Downloading the audio' });

async function openLinkDialog(page: Page) {
  await expect(youtubeButton(page)).toBeVisible();
  await youtubeButton(page).click();
}

async function sendLink(page: Page, link: string) {
  await openLinkDialog(page);
  await linkField(page).fill(link);
  await importButton(page).click();
}

async function holdDownload(page: Page) {
  const { opened, release } = gate();
  const sent: unknown[] = [];
  const body = readFileSync(clip());
  await page.route(LINK_IMPORT, async (route) => {
    sent.push(route.request().postDataJSON());
    await opened;
    await route.fulfill({ contentType: 'audio/wav', headers: { 'X-File-Name': encodeURIComponent('Held song.wav') }, body }).catch(() => {});
  });
  return { release, sent };
}

test.describe('dev server', () => {
  test.use({ baseURL: 'http://localhost:5174', serviceWorkers: 'block' });

  test('AC1: a pasted link ends in the import summary and the saved piece opens in practice', async ({ page }) => {
    test.setTimeout(90_000);
    await openLibrary(page);
    await expect(youtubeButton(page)).toHaveAccessibleName('Paste a YouTube link');
    await page.evaluate(() => {
      const g = globalThis as unknown as { dialogsSeen: (string | null)[] };
      g.dialogsSeen = [];
      new MutationObserver(() => {
        for (const d of document.querySelectorAll('[role="dialog"]')) g.dialogsSeen.push(d.getAttribute('aria-label'));
      }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['aria-label'] });
    });
    await sendLink(page, LINK);
    await expect(summary(page).getByRole('heading', { level: 2 })).toHaveText(`Imported: ${TITLE}`, { timeout: SLOW });
    const seen = await page.evaluate(() => (globalThis as unknown as { dialogsSeen: string[] }).dialogsSeen);
    expect(seen).toContain('Downloading the audio');
    expect(seen).toContain('Working out the notes');

    await summary(page).getByRole('button', { name: 'Save and practise' }).click();
    await expect(page.getByRole('button', { name: /Start/ })).toBeVisible();
    const opened = await page.evaluate(() => {
      const s = (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState();
      return { title: (s.score as unknown as { title: string }).title, notes: s.score.notes.length };
    });
    expect(opened.title).toBe(TITLE);
    expect(opened.notes).toBeGreaterThan(0);
  });

  for (const [what, answer, message] of [
    ['shows the reason', (route: Route) => route.fulfill({ status: 422, json: { error: 'This video is unavailable' } }), 'This video is unavailable'],
    ['with an unreadable answer says so', (route: Route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>OpenKeys</title>' }), 'Could not download the audio. Nothing was saved.'],
    ['with a lost connection says so', (route: Route) => route.abort(), 'Could not download the audio. Nothing was saved.'],
  ] as const) {
    test(`AC3: a failed download ${what} and saves nothing`, async ({ page }) => {
      await openLibrary(page);
      await page.route(LINK_IMPORT, answer);
      await sendLink(page, 'https://youtu.be/gone0000001');
      await expect(toasts(page)).toContainText(message);
      await expect(downloading(page)).toHaveCount(0);
      await expect(working(page)).toHaveCount(0);
      await expect(summary(page)).toHaveCount(0);
      await expectNothingSaved(page);
    });
  }

  test('AC5: a wrong link is refused in the dialog, and the corrected one is sent and can be cancelled', async ({ page }) => {
    await openLibrary(page);
    const { release, sent } = await holdDownload(page);
    await openLinkDialog(page);
    await linkField(page).fill(LINK);
    await page.keyboard.press('Escape');
    await expect(linkDialog(page)).toHaveCount(0);
    await openLinkDialog(page);
    await linkDialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(linkDialog(page)).toHaveCount(0);
    await openLinkDialog(page);
    await expect(linkDialog(page)).not.toContainText(/link to one YouTube video/i);
    for (const wrong of ['https://www.youtube.com/playlist?list=PLsuccess0001', 'nocturne in E flat']) {
      await linkField(page).fill(wrong);
      await importButton(page).click();
      await expect(linkDialog(page)).toContainText(/link to one YouTube video/i);
      await expect(linkField(page)).toHaveValue(wrong);
    }
    expect(sent).toEqual([]);

    await linkField(page).fill(LINK);
    await importButton(page).click();
    await expect(linkDialog(page)).toHaveCount(0);
    await expect(downloading(page)).toBeVisible();
    await expect(downloading(page).getByRole('progressbar')).toHaveCount(0);
    expect(sent).toEqual([{ url: expect.stringContaining('success0001') }]);

    const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/__link-import'));
    await downloading(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await aborted;
    release();
    await expect(downloading(page)).toHaveCount(0);
    await expectNothingSaved(page);
    expect(await page.getByRole('dialog').count()).toBe(0);
  });

  test('AC14: a file dropped during the download is refused and the download carries on', async ({ page }) => {
    test.setTimeout(90_000);
    await openLibrary(page);
    const { release } = await holdDownload(page);
    await sendLink(page, LINK);
    await expect(downloading(page)).toBeVisible();
    await drop(page, { path: file('tune.abc', ABC), type: 'text/vnd.abc' });
    await expect(toasts(page)).toContainText(/Still downloading/);
    await expect(downloading(page)).toBeVisible();
    await expect(summary(page)).toHaveCount(0);
    release();
    await expect(summary(page).getByRole('heading', { level: 2 })).toHaveText('Imported: Held song', { timeout: SLOW });
  });

  for (const [when, dropped, open, message] of [
    ['an import summary is open', () => ({ path: file('tune.abc', ABC), type: 'text/vnd.abc' }), summary, 'Save or cancel the open import first.'],
    ['a recording is being imported', () => ({ path: clip(), type: 'audio/wav' }), working, 'Still working out the notes in "clip.wav". Wait or cancel first.'],
  ] as const) {
    test(`AC14: a link sent while ${when} is refused`, async ({ page }) => {
      await openLibrary(page);
      await holdModel(page);
      const { sent } = await holdDownload(page);
      await openLinkDialog(page);
      await linkField(page).fill(LINK);
      await drop(page, dropped());
      await expect(open(page)).toBeVisible();
      await importButton(page).dispatchEvent('click');
      await expect(toasts(page)).toContainText(message);
      await expect(open(page)).toBeVisible();
      await expect(downloading(page)).toHaveCount(0);
      expect(sent).toEqual([]);
    });
  }
});

test('AC2: the public version offers a file import and nothing for YouTube', async ({ page }) => {
  await openLibrary(page);
  await expect(page.getByRole('button', { name: 'Import a file' })).toBeVisible();
  await expect(youtubeButton(page)).toHaveCount(0);
});

test('AC4: no file of the public build mentions YouTube or the download tool', () => {
  const root = join(test.info().config.rootDir, '..');
  const dist = join(root, 'dist');
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  expect(files.some((path) => path.endsWith('.js.map'))).toBe(true);
  const mentions = files.filter((path) => /youtube|yt-dlp/i.test(readFileSync(path, 'utf8').replaceAll(root, '')));
  expect(mentions.map((path) => relative(dist, path))).toEqual([]);
});

test('AC15: the import hint in the library mentions audio files', async ({ page }) => {
  await openLibrary(page);
  await expect(page.locator('p', { hasText: 'anywhere on this page' })).toContainText(/audio/i);
});
