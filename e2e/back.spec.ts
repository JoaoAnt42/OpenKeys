import { test, expect as baseExpect, type Page } from '@playwright/test';
import { nav, openApp, openMore, openSong, playMoments, setSettings, stubSilentMic, toolbarButton, type OK } from './helpers';
import { LANDSCAPE, PORTRAIT, phonePortrait } from './phone';

const expect = baseExpect.configure({ timeout: 3_000 });

test.use(phonePortrait);

const heading = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('heading', { level: 1, name });
const today = (page: Page) => heading(page, /^(Today|Learn piano)/);
const library = (page: Page) => heading(page, 'Library');
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const results = (page: Page) => dialog(page, 'Take results');

async function back(page: Page) {
  await page.waitForTimeout(200);
  await page.goBack();
}

async function launch(page: Page) {
  await page.goto('about:blank');
  await openApp(page);
}

async function practiseOde(page: Page) {
  await page.locator('.card', { hasText: 'Ode to Joy' }).getByRole('button', { name: 'Practise' }).click();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
}

async function openOdeFromLibrary(page: Page) {
  await nav(page, 'Library').click();
  await practiseOde(page);
}

const firstMoments = (page: Page) =>
  page.evaluate(() => {
    const { notes } = (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().score;
    const beats = [...new Set(notes.map((n) => n.startBeat))].sort((a, b) => a - b).slice(0, 3);
    return beats.map((beat) => notes.filter((n) => n.startBeat === beat).map((n) => n.midi));
  });

async function startTake(page: Page) {
  await toolbarButton(page, 'Start').click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
  await playMoments(page, await firstMoments(page), 30);
}

async function finishTake(page: Page) {
  await startTake(page);
  await toolbarButton(page, 'Stop').click();
  await expect(results(page)).toBeVisible();
}

test('AC1 AC2: "Choose another song" is in view with every results action and opens the Library, and Back then goes Library, Today', async ({ page }) => {
  await launch(page);
  await nav(page, 'Library').click();
  for (const viewport of [PORTRAIT, LANDSCAPE]) {
    await page.setViewportSize(viewport);
    await practiseOde(page);
    await finishTake(page);
    const choose = results(page).getByRole('button', { name: 'Choose another song', exact: true });
    await expect(choose).toBeVisible();
    for (const action of await results(page).getByRole('button', { name: /^(Try again|Replay my take|Choose another song|Close)$/ }).all()) {
      await expect(action).toBeInViewport({ ratio: 1 });
    }
    await choose.tap();
    await expect(library(page)).toBeVisible();
  }
  await practiseOde(page);
  await back(page);
  await expect(library(page)).toBeVisible();
  await back(page);
  await expect(today(page)).toBeVisible();
});

test('AC2 AC5: Back opens the screen before, and leaves the app from Today, also when reached from the nav or by a reload', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await back(page);
  await expect(library(page)).toBeVisible();

  await nav(page, 'Free play').click();
  await nav(page, 'Practice').click();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await back(page);
  await expect(heading(page, 'Free play')).toBeVisible();
  await nav(page, 'Today').click();
  await expect(today(page)).toBeVisible();
  await back(page);
  await expect(page).toHaveURL('about:blank');

  await openSong(page, 'builtin-ode-R');
  await back(page);
  await expect(today(page)).toBeVisible();

  await openOdeFromLibrary(page);
  await page.reload();
  await expect(today(page)).toBeVisible();
  await back(page);
  await expect(page).toHaveURL('about:blank');
});

test('AC3: Back closes only the open options, menu or results, and the next Backs leave the screen', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);

  await toolbarButton(page, 'Options').click();
  await expect(dialog(page, 'Options')).toBeVisible();
  await back(page);
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(dialog(page, 'Options')).toBeHidden();

  await toolbarButton(page, 'Menu').tap();
  await expect(nav(page, 'Today')).toBeInViewport();
  await back(page);
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(nav(page, 'Today')).not.toBeInViewport();

  await finishTake(page);
  await back(page);
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(results(page)).toBeHidden();

  await back(page);
  await expect(library(page)).toBeVisible();
  await back(page);
  await expect(today(page)).toBeVisible();
});

test('AC3: Back and Escape close only the take replay and keep the results', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await finishTake(page);
  const replay = dialog(page, 'Take replay');
  const openReplay = async () => {
    await results(page).getByRole('button', { name: 'Replay my take' }).click();
    await expect(replay).toBeVisible();
  };

  await openReplay();
  await back(page);
  await expect(results(page)).toBeVisible();
  await expect(replay).toBeHidden();

  await openReplay();
  await page.keyboard.press('Escape');
  await expect(replay).toBeHidden();
  await expect(results(page)).toBeVisible();
});

test('AC3: Back closes neither the sound check nor the results under it', async ({ page }) => {
  await stubSilentMic(page);
  await launch(page);
  await openOdeFromLibrary(page);
  await finishTake(page);
  await setSettings(page, { inputSource: 'mic' });
  await page.getByRole('button', { name: 'Turn on the microphone' }).click();
  await page.locator('.toast').getByRole('button', { name: 'Sound check' }).click();
  const soundCheck = dialog(page, 'Sound check');
  await expect(soundCheck).toBeVisible();

  await back(page);
  await expect(soundCheck).toBeVisible();
  await expect(results(page)).toBeVisible();

  await soundCheck.getByRole('button', { name: 'Close', exact: true }).click();
  await back(page);
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(results(page)).toBeHidden();
});

test('AC3 AC4: Back keeps a versus game under its dialog, and drops it during a turn', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await toolbarButton(page, 'Options').click();
  await dialog(page, 'Options').getByRole('button', { name: 'Versus', exact: true }).click();
  const versus = dialog(page, 'Versus');
  await versus.getByRole('textbox', { name: 'Player 1' }).fill('Ana');
  await versus.getByRole('textbox', { name: 'Player 2' }).fill('Bo');
  await versus.getByRole('button', { name: 'Start game' }).click();
  await expect(versus).toContainText("Ana's turn");

  await back(page);
  await expect(versus).toContainText("Ana's turn");

  await versus.getByRole('button', { name: 'Start turn' }).click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
  await back(page);
  await expect(library(page)).toBeVisible();
  await nav(page, 'Practice').click();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(versus).toBeHidden();
});

test('AC4: Back during a take stops it and leaves the practice screen, with no results', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await startTake(page);
  await back(page);
  await expect(library(page)).toBeVisible();
  await expect(results(page)).toHaveCount(0);

  await nav(page, 'Practice').click();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(toolbarButton(page, 'Stop')).toHaveCount(0);
  await expect(results(page)).toHaveCount(0);
});

test('AC5: on Today, Back closes the More list first and then leaves the app, and the skip link adds no step', async ({ page }) => {
  await launch(page);
  await openMore(page);
  await back(page);
  await expect(today(page)).toBeVisible();
  await expect(nav(page, 'More')).toHaveAttribute('aria-expanded', 'false');

  await openMore(page);
  await nav(page, 'Settings').click();
  await expect(heading(page, 'Settings')).toBeVisible();
  await back(page);
  await expect(today(page)).toBeVisible();

  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await back(page);
  await expect(page).toHaveURL('about:blank');
});
