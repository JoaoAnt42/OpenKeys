import { test, expect as baseExpect, type Page } from '@playwright/test';
import { ABC, drop, file, nav, openApp, sidebar, summary, toasts } from './helpers';

const expect = baseExpect.configure({ timeout: 3000 });

const LINK = 'https://youtu.be/success0001';

const sidebarButton = (page: Page, name: string) => sidebar(page).getByRole('button', { name, exact: true });
const option = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const youtubeButton = (page: Page) => page.getByRole('button', { name: /YouTube/i });
const linkDialog = (page: Page) => page.getByRole('dialog', { name: 'Paste a YouTube link' });
const myPiece = (page: Page, title: string) =>
  page
    .getByRole('navigation', { name: 'Pieces' })
    .getByRole('group', { name: 'My music' })
    .getByRole('button', { name: new RegExp(`^${title}`) });
const card = (page: Page, title: string) => page.locator('.card', { hasText: title });

async function openDataSettings(page: Page) {
  await nav(page, 'Settings').click();
  await page.getByRole('tab', { name: 'Data' }).click();
}

test('AC8: the public Add music menu, docked and on the rail, opens the Script editor and imports a file, with nothing for YouTube', async ({ page }) => {
  await openApp(page);
  await expect(sidebarButton(page, 'Add music')).toHaveAttribute('aria-expanded', 'false');
  await sidebarButton(page, 'Add music').click();
  await expect(sidebarButton(page, 'Add music')).toHaveAttribute('aria-expanded', 'true');
  await expect(option(page, 'Import a file')).toBeVisible();
  await expect(youtubeButton(page)).toHaveCount(0);
  await option(page, 'Write or paste ABC').click();
  await expect(page.getByRole('heading', { name: 'Script editor' })).toBeVisible();

  await sidebarButton(page, 'Close sidebar').click();
  await expect(sidebarButton(page, 'Open sidebar')).toBeVisible();
  await sidebarButton(page, 'Add music').click();
  await expect(option(page, 'Write or paste ABC')).toBeVisible();
  await expect(youtubeButton(page)).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await option(page, 'Import a file').click();
  await (await chooser).setFiles(file('tune.abc', ABC));
  await expect(summary(page).getByRole('heading', { level: 2 })).toHaveText('Imported: Little tune');
});

test.describe('dev server', () => {
  test.use({ baseURL: 'http://localhost:5174', serviceWorkers: 'block' });

  test('AC8: under npm run dev the menu also offers a YouTube link, whose dialog stays open over the sidebar and takes Escape alone', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await openApp(page);
    await expect(sidebarButton(page, 'Open sidebar')).toBeVisible();
    await sidebarButton(page, 'Open sidebar').click();
    await sidebarButton(page, 'Add music').click();
    await expect(option(page, 'Import a file')).toBeVisible();
    await expect(option(page, 'Write or paste ABC')).toBeVisible();
    await option(page, 'Paste a YouTube link').click();

    const field = linkDialog(page).getByRole('textbox', { name: 'YouTube link' });
    await linkDialog(page).click({ position: { x: 10, y: 10 } });
    await linkDialog(page).getByRole('heading', { name: 'Paste a YouTube link' }).click();
    await field.click();
    await page.keyboard.type(LINK);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+x');
    await expect(field).toHaveValue('');
    await page.keyboard.press('Control+v');
    await expect(field).toHaveValue(LINK);

    await page.keyboard.press('Escape');
    await expect(linkDialog(page)).toHaveCount(0);
    await expect(option(page, 'Paste a YouTube link')).toBeVisible();
    await expect(sidebarButton(page, 'Close sidebar')).toBeVisible();
  });
});

test('AC9: a piece imported, renamed, deleted or restored from a backup changes My music without a reload', async ({ page }) => {
  await openApp(page);
  await drop(page, { path: file('tune.abc', ABC), type: 'text/vnd.abc' });
  await summary(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(myPiece(page, 'Little tune')).toBeVisible();

  await nav(page, 'Library').click();
  await card(page, 'Little tune').getByRole('button', { name: 'Edit' }).click();
  await summary(page).getByLabel('Title', { exact: true }).fill('Night tune');
  await summary(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(myPiece(page, 'Night tune')).toBeVisible();
  await expect(myPiece(page, 'Little tune')).toHaveCount(0);

  await openDataSettings(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const backup = test.info().outputPath('backup.json');
  expect((await download).suggestedFilename()).toMatch(/^duetkeys-backup-\d{4}-\d{2}-\d{2}\.json$/);
  await (await download).saveAs(backup);

  await nav(page, 'Library').click();
  page.once('dialog', (dialog) => void dialog.accept());
  await card(page, 'Night tune').getByRole('button', { name: 'Delete' }).click();
  await expect(card(page, 'Night tune')).toHaveCount(0);
  await expect(myPiece(page, 'Night tune')).toHaveCount(0);

  await openDataSettings(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import backup' }).click();
  await (await chooser).setFiles(backup);
  await expect(toasts(page)).toContainText('Restored');
  await expect(myPiece(page, 'Night tune')).toBeVisible();
});
