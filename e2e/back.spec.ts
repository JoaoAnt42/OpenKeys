import { test, expect as baseExpect, type Page } from '@playwright/test';
import { goTo, momentsOf, nav, openApp, openMore, openSong, playMoments, setSettings, stubSilentMic, takeResults, toolbarButton, toolbarSelect, type OK } from './helpers';
import { LANDSCAPE, PORTRAIT, phonePortrait } from './phone';

const expect = baseExpect.configure({ timeout: 3_000 });

test.use(phonePortrait);

const heading = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('heading', { level: 1, name });
const today = (page: Page) => heading(page, /^(Today|Learn piano)/);
const library = (page: Page) => heading(page, 'Library');
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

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

async function startTake(page: Page) {
  await toolbarButton(page, 'Start').click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
  await playMoments(page, (await momentsOf(page)).slice(0, 3), 30);
}

async function finishTake(page: Page) {
  await startTake(page);
  await toolbarButton(page, 'Stop').click();
  await expect(takeResults(page)).toBeVisible();
}

test('AC1 AC2: "Choose another song" is in view with every results action and opens the Library, and Back then goes Library, Today', async ({ page }) => {
  await launch(page);
  await nav(page, 'Library').click();
  for (const viewport of [PORTRAIT, LANDSCAPE]) {
    await page.setViewportSize(viewport);
    await practiseOde(page);
    await finishTake(page);
    const choose = takeResults(page).getByRole('button', { name: 'Choose another song', exact: true });
    await expect(choose).toBeVisible();
    const actions = viewport === PORTRAIT ? ['Try again', 'Replay my take', 'Choose another song'] : ['Try again', 'Replay my take', 'Choose another song', 'Close'];
    for (const name of actions) {
      await expect(takeResults(page).getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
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
  await expect(takeResults(page)).toBeHidden();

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
    await takeResults(page).getByRole('button', { name: 'Replay my take' }).click();
    await expect(replay).toBeVisible();
  };

  await openReplay();
  await back(page);
  await expect(takeResults(page)).toBeVisible();
  await expect(replay).toBeHidden();

  await openReplay();
  await page.keyboard.press('Escape');
  await expect(replay).toBeHidden();
  await expect(takeResults(page)).toBeVisible();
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

  for (const close of [back, (p: Page) => p.keyboard.press('Escape')]) {
    await close(page);
    await expect(soundCheck).toBeVisible();
    await expect(takeResults(page)).toBeVisible();
  }

  await soundCheck.getByRole('button', { name: 'Close', exact: true }).click();
  await back(page);
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(takeResults(page)).toBeHidden();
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
  await expect(takeResults(page)).toHaveCount(0);

  await nav(page, 'Practice').click();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await expect(toolbarButton(page, 'Stop')).toHaveCount(0);
  await expect(takeResults(page)).toHaveCount(0);
});

test('AC5: on Today, Back closes the More list first and then leaves the app, and the skip link adds no step', async ({ page }) => {
  await launch(page);
  await openMore(page);
  await back(page);
  await expect(today(page)).toBeVisible();
  await expect(nav(page, 'More')).toHaveAttribute('aria-expanded', 'false');
  await back(page);
  await expect(page).toHaveURL('about:blank');

  await launch(page);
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

test('AC2: after leaving a piece for another screen and reopening it, Back opens that screen', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await toolbarButton(page, 'Menu').tap();
  await nav(page, 'Free play').click();
  await expect(heading(page, 'Free play')).toBeVisible();
  await nav(page, 'Practice').click();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
  await back(page);
  await expect(heading(page, 'Free play')).toBeVisible();
});

test('AC5: Back still leaves the app from Today after more screens than the browser remembers', async ({ page }) => {
  await launch(page);
  for (let i = 0; i < 20; i++) for (const screen of ['library', 'course', 'drills']) await goTo(page, screen);
  await nav(page, 'Today').click();
  await expect(today(page)).toBeVisible();
  await back(page);
  await expect(page).toHaveURL('about:blank');
});

for (const [name, patch] of [
  ['Calibration', { calibrationOpen: true }],
  ['Working out the notes', { transcribing: { name: 'clip.wav', progress: 0.5, cancel: null } }],
] as const) {
  test(`Back leaves the ${name} dialog and the screen under it alone`, async ({ page }) => {
    await launch(page);
    await nav(page, 'Library').click();
    await page.evaluate((p) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().set(p), patch);
    await expect(dialog(page, name)).toBeVisible();
    await back(page);
    await expect(dialog(page, name)).toBeVisible();
    await expect(library(page)).toBeVisible();
  });
}

test('Back leaves the import summary and the screen under it alone', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await page.evaluate(() => {
    const app = (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState();
    app.set({ pendingImport: app.score });
  });
  await expect(dialog(page, 'Import summary')).toBeVisible();
  await back(page);
  await expect(dialog(page, 'Import summary')).toBeVisible();
  await expect(toolbarButton(page, 'Start')).toBeVisible();
});

test('Back and Escape close only the shortcuts help', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  const help = dialog(page, 'Keyboard shortcuts');
  for (const close of [back, (p: Page) => p.keyboard.press('Escape')]) {
    await page.keyboard.press('?');
    await expect(help).toBeVisible();
    await close(page);
    await expect(toolbarButton(page, 'Start')).toBeVisible();
    await expect(help).toBeHidden();
  }
});

test('AC4: Back while the sound is still starting cancels the take', async ({ page }) => {
  await launch(page);
  await openOdeFromLibrary(page);
  await toolbarSelect(page, 'Mode').selectOption('listen');
  await page.evaluate(() => {
    const runtime = (globalThis as unknown as { __openkeys: { runtime: { ensureAudio: () => Promise<unknown> } } }).__openkeys.runtime;
    const ensureAudio = runtime.ensureAudio.bind(runtime);
    runtime.ensureAudio = async () => {
      await new Promise((r) => setTimeout(r, 1000));
      return ensureAudio();
    };
  });
  await toolbarButton(page, 'Start').click();
  await back(page);
  await expect(library(page)).toBeVisible();
  await page.waitForTimeout(1500);
  const playing = await page.evaluate(() => (globalThis as unknown as { __openkeys: { runtime: { engine: { player: { playing: boolean } } } } }).__openkeys.runtime.engine.player.playing);
  expect(playing).toBe(false);
});

test('a hash typed in the address bar does not break Back', async ({ page }) => {
  await launch(page);
  await nav(page, 'Library').click();
  await page.evaluate(() => (location.hash = 'main'));
  await nav(page, 'Free play').click();
  await expect(heading(page, 'Free play')).toBeVisible();
  await back(page);
  await expect(today(page)).toBeVisible();
});
