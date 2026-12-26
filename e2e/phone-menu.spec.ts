import { test, expect as baseExpect, type Locator, type Page } from '@playwright/test';
import { goTo, nav, openApp, openSong, toasts, toolbarButton, type OK } from './helpers';
import { LANDSCAPE, PORTRAIT, phoneLandscape, phonePortrait } from './phone';

const expect = baseExpect.configure({ timeout: 3_000 });

const BAR_SCREENS = [
  { name: 'Today', heading: /Today|Learn piano/ },
  { name: 'Library', heading: 'Library' },
  { name: 'Practice', heading: 'Practice' },
  { name: 'Free play', heading: 'Free play' },
];
const MORE_SCREENS = ['Course', 'Drills', 'Script editor', 'Progress', 'Settings'];
const BAR = [...BAR_SCREENS.map((s) => s.name), 'More'];
const TOAST = 'Saved to your library';

const menuButtons = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button');
const bar = (page: Page) => page.locator('header.nav');
const heading = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('heading', { level: 1, name, exact: true });
const toast = (page: Page) => toasts(page).locator('.toast', { hasText: TOAST });
const menuHandle = (page: Page) => toolbarButton(page, 'Menu');

async function openMore(page: Page) {
  const more = nav(page, 'More');
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
}

async function expectMoreClosed(page: Page) {
  await expect(nav(page, 'More')).toHaveAttribute('aria-expanded', 'false');
  for (const name of MORE_SCREENS) await expect(nav(page, name)).toHaveCount(0);
}

const raiseToast = (page: Page) =>
  page.evaluate((text) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().toast(text), TOAST);

const edges = (target: Locator) =>
  target.evaluate((e) => {
    const { top, bottom } = e.getBoundingClientRect();
    return { top, bottom, viewport: window.innerHeight, hidden: getComputedStyle(e).visibility === 'hidden' };
  });

const gapToBottom = async (page: Page) => {
  const { bottom, viewport } = await edges(bar(page));
  return Math.round(viewport - bottom);
};

const barTop = async (page: Page) => Math.round((await edges(bar(page))).top);

const barInView = async (page: Page) => {
  const { top, bottom, viewport, hidden } = await edges(bar(page));
  return !hidden && bottom > 1 && top < viewport - 1;
};

const settledBarInView = async (page: Page) => {
  await bar(page).evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  return barInView(page);
};

async function swipeDownFromTop(page: Page) {
  const touch = await page.context().newCDPSession(page);
  const x = page.viewportSize()!.width / 2;
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 4 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 120 }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
}

async function mouseToTopEdge(page: Page) {
  const x = page.viewportSize()!.width / 2;
  await page.mouse.move(x, 200);
  await page.mouse.move(x, 1);
}

const clearanceAboveBar = async (page: Page, content: Locator) => Math.floor((await edges(bar(page))).top - (await edges(content)).bottom + 0.5);

async function scrollToEnd(page: Page) {
  await page.getByRole('main').evaluate((e) => {
    e.scrollTop = e.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
}

async function openPiece(page: Page) {
  await openSong(page, 'Ode to Joy', 'Right hand');
  await expect.poll(() => barInView(page)).toBe(false);
}

for (const [orientation, device] of [
  ['portrait', phonePortrait],
  ['landscape', phoneLandscape],
] as const) {
  test.describe(`phone ${orientation} menu`, () => {
    test.use(device);

    test(`AC15 ${orientation}: the bar shows Today, Library, Practice, Free play and More without scrolling`, async ({ page }) => {
      await openApp(page);
      await expect(menuButtons(page)).toHaveText(BAR);
      for (const name of BAR) await expect(nav(page, name)).toBeInViewport({ ratio: 0.99 });
      const sidewaysScroll = await bar(page).evaluate((e) =>
        Math.max(0, ...[e, ...e.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowX)).map((el) => el.scrollWidth - el.clientWidth)),
      );
      expect(sidewaysScroll).toBe(0);
      await expect(nav(page, 'More')).toHaveAttribute('aria-expanded', 'false');
    });

    test(`AC15 ${orientation}: More lists Course, Drills, Script editor, Progress and Settings`, async ({ page }) => {
      await openApp(page);
      await openMore(page);
      await expect(menuButtons(page)).toHaveCount(BAR.length + MORE_SCREENS.length);
      for (const name of MORE_SCREENS) await expect(nav(page, name)).toBeInViewport({ ratio: 0.99 });
    });

    test(`AC15 ${orientation}: each of the nine screens opens and is marked, on More too when inside it`, async ({ page }) => {
      await openApp(page);
      for (const screen of BAR_SCREENS) {
        await nav(page, screen.name).click();
        await expect(heading(page, screen.heading)).toBeVisible();
        await expect(nav(page, screen.name)).toHaveAttribute('aria-current', 'page');
        await expect(nav(page, 'More')).toBeVisible();
        await expect(nav(page, 'More')).not.toHaveAttribute('aria-current', 'page');
      }
      for (const name of MORE_SCREENS) {
        await openMore(page);
        await nav(page, name).click();
        await expect(heading(page, name)).toBeVisible();
        await expect(nav(page, 'More')).toHaveAttribute('aria-current', 'page');
        await openMore(page);
        await expect(nav(page, name)).toHaveAttribute('aria-current', 'page');
      }
    });

    test(`AC15 ${orientation}: More closes on a tap outside, on Escape and on picking a screen`, async ({ page }) => {
      await openApp(page);
      await openMore(page);
      await page.getByRole('main').getByRole('heading').first().tap();
      await expectMoreClosed(page);
      await openMore(page);
      await page.keyboard.press('Escape');
      await expectMoreClosed(page);
      await openMore(page);
      await nav(page, 'Settings').tap();
      await expect(heading(page, 'Settings')).toBeVisible();
      await expectMoreClosed(page);
    });
  });
}

test.describe('phone portrait bottom bar', () => {
  test.use(phonePortrait);

  test('AC16 portrait: the bar is at the bottom of the screen and moves to the top in landscape', async ({ page }) => {
    await openApp(page);
    await expect.poll(() => gapToBottom(page)).toBe(0);
    expect(await barTop(page)).toBeGreaterThan(PORTRAIT.height / 2);
    await page.setViewportSize(LANDSCAPE);
    await expect.poll(() => barTop(page)).toBe(0);
  });

  for (const [screen, title] of [
    ['library', 'Library'],
    ['settings', 'Settings'],
  ]) {
    test(`AC16 portrait: the end of ${title} scrolls clear of the bar`, async ({ page }) => {
      await openApp(page);
      await goTo(page, screen);
      await expect(heading(page, title)).toBeVisible();
      const last = page.getByRole('main').locator('.card').last();
      await expect(last).toBeVisible();
      expect(await page.getByRole('main').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
      await expect
        .poll(async () => {
          await scrollToEnd(page);
          return clearanceAboveBar(page, last);
        })
        .toBeGreaterThanOrEqual(0);
      await expect(last).toBeInViewport();
    });
  }

  test('AC16 portrait: a toast shows above the bar', async ({ page }) => {
    await openApp(page);
    await raiseToast(page);
    await expect(toast(page)).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => clearanceAboveBar(page, toast(page))).toBeGreaterThanOrEqual(0);
  });

  test('AC16 portrait: with a piece open the Menu button brings the bar up from the bottom and a tap outside hides it', async ({ page }) => {
    await openPiece(page);
    await menuHandle(page).tap();
    await expect.poll(() => gapToBottom(page)).toBe(0);
    await expect.poll(() => barInView(page)).toBe(true);
    await page.touchscreen.tap(PORTRAIT.width / 2, PORTRAIT.height / 2);
    await expect.poll(() => barInView(page)).toBe(false);
  });

  for (const [gesture, perform] of [
    ['a swipe down from the top', swipeDownFromTop],
    ['a mouse at the top edge', mouseToTopEdge],
  ] as const) {
    test(`AC16 portrait: with a piece open ${gesture} leaves the bar out of view, unlike in landscape`, async ({ page }) => {
      await openPiece(page);
      await perform(page);
      expect(await settledBarInView(page)).toBe(false);
      await page.setViewportSize(LANDSCAPE);
      await expect(async () => {
        await perform(page);
        expect(await settledBarInView(page)).toBe(true);
      }).toPass({ timeout: 3_000 });
    });
  }

  test('AC16 portrait: with a piece open and the menu shown, a toast is above the bar', async ({ page }) => {
    await openPiece(page);
    await menuHandle(page).tap();
    await expect.poll(() => barInView(page)).toBe(true);
    await raiseToast(page);
    await expect(toast(page)).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => clearanceAboveBar(page, toast(page))).toBeGreaterThanOrEqual(0);
  });
});
