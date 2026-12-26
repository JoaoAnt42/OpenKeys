import { expect as baseExpect, test, type Page } from '@playwright/test';
import { goTo, openApp, setSettings, toolbar, toolbarButton as button, type OK } from './helpers';

type Heard = { heard: number };

const expect = baseExpect.configure({ timeout: 3000 });

const DESKTOP = { width: 1440, height: 800 };

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Sidebar' });
const menu = (page: Page) => button(page, 'Menu');
const closeSidebar = (page: Page) => sidebar(page).getByRole('button', { name: 'Close sidebar' });
const search = (page: Page) => sidebar(page).getByRole('searchbox', { name: 'Search pieces' });
const piece = (page: Page, title: string) =>
  sidebar(page)
    .getByRole('navigation', { name: 'Pieces' })
    .getByRole('button', { name: new RegExp(`^${title}`) })
    .first();
const openedPiece = (page: Page, title: string) => page.getByRole('main').getByText(new RegExp(`^${title} · `));

async function openMary(page: Page) {
  await openApp(page);
  await goTo(page, 'library');
  await page.locator('.card', { hasText: 'Mary Had a Little Lamb' }).getByRole('button', { name: 'Easy' }).click();
  await expect(button(page, 'Start')).toBeVisible();
  await expect(page.locator('.sheet-wrap .osmd-host g.staffline').first()).toBeAttached({ timeout: 15_000 });
}

const boxes = (page: Page) =>
  Promise.all(
    [page.getByRole('main'), page.locator('.sheet-wrap'), page.locator('.falling-wrap'), page.locator('.keyboard')].map(async (part) => (await part.boundingBox())!),
  );

const sidebarCoversSheet = async (page: Page) => {
  const panel = (await sidebar(page).boundingBox())!;
  const sheet = (await page.locator('.sheet-wrap').boundingBox())!;
  return page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('aside'), { x: panel.x + panel.width / 2, y: sheet.y + sheet.height / 2 });
};

const pointBesideSidebar = async (page: Page) => {
  const sheet = (await page.locator('.sheet-wrap').boundingBox())!;
  return { x: sheet.x + sheet.width - 5, y: sheet.y + sheet.height / 2 };
};

const focusInSidebar = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('aside'));

async function rowsNotReachedByTab(page: Page) {
  const rows = sidebar(page).getByRole('navigation').getByRole('button');
  const count = await rows.count();
  expect(count).toBeGreaterThan(9);
  await rows.evaluateAll((all) => all.forEach((row) => row.setAttribute('data-unreached', '')));
  for (let i = 0; i < count + 10; i++) {
    await page.keyboard.press('Tab');
    await page.evaluate(() => document.activeElement?.removeAttribute('data-unreached'));
  }
  return rows.evaluateAll((all) => all.filter((row) => row.hasAttribute('data-unreached')).map((row) => row.textContent!.trim()));
}

const toolbarFaults = (page: Page) =>
  toolbar(page).evaluate((bar) => {
    const controls = [...bar.querySelectorAll<HTMLElement>('button, select, input')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 1);
    const faults = controls.flatMap((el) => {
      const name = el.getAttribute('aria-label') ?? el.textContent!.trim();
      const r = el.getBoundingClientRect();
      const parent = el.parentElement!.getBoundingClientRect();
      return [
        (r.left < -0.5 || r.right > window.innerWidth + 0.5) && `${name}: past the screen edge`,
        (r.left < parent.left - 0.5 || r.right > parent.right + 0.5 || r.top < parent.top - 0.5 || r.bottom > parent.bottom + 0.5) && `${name}: clipped by its parent`,
        el.tagName === 'BUTTON' && el.scrollWidth - el.clientWidth > 1 && `${name}: label cut`,
      ].filter(Boolean);
    });
    return bar.scrollWidth > bar.clientWidth ? [...faults, 'the toolbar scrolls sideways'] : faults;
  });

const controlsOffTheLine = (page: Page) =>
  toolbar(page).evaluate((bar) => {
    const controls = [...bar.querySelectorAll<HTMLElement>('button, select, input')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 1);
    const centre = (el: Element) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2;
    return controls.filter((el) => Math.abs(centre(el) - centre(controls[0])) > 2).map((el) => el.getAttribute('aria-label') ?? el.textContent!.trim());
  });

const listenForNotes = (page: Page) =>
  page.evaluate(() => {
    const state = window as unknown as Heard;
    state.heard = 0;
    (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.bus.events.on((e) => {
      if (e.kind === 'noteOn') state.heard++;
    });
  });

const notesHeard = (page: Page) => page.evaluate(() => (window as unknown as Heard).heard);

const SHORTCUTS_AND_NOTE_KEYS = ['d', 'Shift+L', 'Shift+H', '-', '?', 'ArrowRight'];

async function expectPracticeUntouched(page: Page) {
  expect(await notesHeard(page)).toBe(0);
  await expect(toolbar(page)).toContainText('100%');
  await expect(toolbar(page)).not.toContainText('Loop bars');
  await expect(button(page, 'Right')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Start')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('AC10 with a mouse, Menu opens the sidebar over the sheet without moving it, and Escape, a click outside or a choice closes it', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openMary(page);
  await expect(menu(page)).toBeVisible();
  await expect(sidebar(page)).toBeHidden();
  const before = await boxes(page);
  expect([before[0].x, before[0].width]).toEqual([0, DESKTOP.width]);

  await menu(page).click();
  await expect(sidebar(page)).toBeVisible();
  expect(await boxes(page)).toEqual(before);
  expect(await sidebarCoversSheet(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sidebar(page)).toBeHidden();

  await menu(page).click();
  await expect(sidebar(page)).toBeVisible();
  const outside = await pointBesideSidebar(page);
  await page.mouse.click(outside.x, outside.y);
  await expect(sidebar(page)).toBeHidden();

  await menu(page).click();
  await piece(page, 'Ode to Joy').click();
  await expect(sidebar(page)).toBeHidden();
  await expect(openedPiece(page, 'Ode to Joy')).toBeVisible();
});

test.describe(() => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });

  test('AC10 AC11 by touch at 768x1024, a tap on a row chooses it, a tap outside closes, and a take disables Menu', async ({ page }) => {
    await openMary(page);
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(sidebar(page)).toBeHidden();
    const before = await boxes(page);
    expect([before[0].x, before[0].width]).toEqual([0, 768]);

    await menu(page).tap();
    await expect(sidebar(page)).toBeVisible();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
    expect(await boxes(page)).toEqual(before);
    await piece(page, 'Ode to Joy').tap();
    await expect(sidebar(page)).toBeHidden();
    await expect(openedPiece(page, 'Ode to Joy')).toBeVisible();

    await menu(page).tap();
    await expect(sidebar(page)).toBeVisible();
    const outside = await pointBesideSidebar(page);
    await page.touchscreen.tap(outside.x, outside.y);
    await expect(sidebar(page)).toBeHidden();

    await button(page, 'Start').tap();
    await expect(button(page, 'Stop')).toBeVisible();
    await expect(menu(page)).toBeDisabled();
  });
});

test('AC11 Menu is disabled during a take and a versus game, and a take from the MIDI restart key closes the sidebar', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openMary(page);
  await expect(menu(page)).toBeVisible();
  await expect(menu(page)).toBeEnabled();

  await button(page, 'Start').click();
  await expect(button(page, 'Stop')).toBeVisible();
  await expect(menu(page)).toBeDisabled();
  await button(page, 'Stop').click();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeEnabled();

  await button(page, 'Versus').click();
  const versus = page.getByRole('dialog', { name: 'Versus' });
  await expect(versus).toBeVisible();
  await expect(menu(page)).toBeDisabled();
  await versus.getByRole('button', { name: 'Quit game' }).click();
  await expect(menu(page)).toBeEnabled();

  await setSettings(page, { restartKey: 21 });
  await menu(page).click();
  await expect(sidebar(page)).toBeVisible();
  await page.evaluate(() => {
    const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    runtime.bus.push({ kind: 'noteOn', midi: 21, time: runtime.engine.now(), velocity: 0.6, confidence: 1, source: 'midi' });
  });
  await expect(button(page, 'Stop')).toBeVisible();
  await expect(sidebar(page)).toBeHidden();
  await expect(menu(page)).toBeDisabled();
  await button(page, 'Stop').click();
  await expect(sidebar(page)).toBeHidden();
});

test('AC12 keys pressed inside the sidebar play no note and trigger no shortcut, and Space on a row chooses it', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openMary(page);
  await listenForNotes(page);
  await expect(menu(page)).toBeVisible();
  await menu(page).click();

  await search(page).click();
  for (const key of [...SHORTCUTS_AND_NOTE_KEYS, 'Space']) await page.keyboard.press(key);
  await expect(search(page)).toHaveValue('dLH-? ');
  await expectPracticeUntouched(page);

  await search(page).fill('');
  await piece(page, 'Ode to Joy').focus();
  for (const key of SHORTCUTS_AND_NOTE_KEYS) await page.keyboard.press(key);
  await expect(sidebar(page)).toBeVisible();
  await expectPracticeUntouched(page);
  await page.keyboard.press('Space');
  await expect(openedPiece(page, 'Ode to Joy')).toBeVisible();
  await expect(sidebar(page)).toBeHidden();
  await page.waitForTimeout(300);
  await expect(button(page, 'Stop')).toHaveCount(0);

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('d');
  await expect.poll(() => notesHeard(page)).toBe(1);
});

test('AC13 with Menu in it, the toolbar cuts nothing around its breakpoints and is one line at 1280 px', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openMary(page);
  await expect(menu(page)).toBeVisible();
  for (const width of [1119, 1120, 1205, 1206, 1280, 1365, 1366, 1440]) {
    await page.setViewportSize({ width, height: DESKTOP.height });
    await expect(menu(page)).toBeInViewport({ ratio: 1 });
    await expect.poll(() => toolbarFaults(page), { message: `${width}px` }).toEqual([]);
    if (width === 1280) expect(await controlsOffTheLine(page)).toEqual([]);
  }
});

test('AC16 by keyboard, the practice sidebar takes the focus, reaches every row with Tab and gives the focus back to Menu', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openMary(page);
  await expect(menu(page)).toBeVisible();
  await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');

  const openWithEnter = async () => {
    await expect(menu(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sidebar(page)).toBeVisible();
    await expect.poll(() => focusInSidebar(page)).toBe(true);
  };
  const expectClosedOnMenu = async () => {
    await expect(sidebar(page)).toBeHidden();
    await expect(menu(page)).toBeFocused();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
  };

  await menu(page).focus();
  await openWithEnter();
  await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(closeSidebar(page)).toHaveAttribute('aria-expanded', 'true');
  expect(await rowsNotReachedByTab(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expectClosedOnMenu();

  await openWithEnter();
  await closeSidebar(page).focus();
  await page.keyboard.press('Enter');
  await expectClosedOnMenu();

  await openWithEnter();
  await piece(page, 'Ode to Joy').focus();
  await page.keyboard.press('Enter');
  await expect(openedPiece(page, 'Ode to Joy')).toBeVisible();
  await expectClosedOnMenu();
});

test('AC16 by keyboard, the sidebar opened from the rail takes the focus and gives it back when it closes', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openApp(page);
  const opener = sidebar(page).getByRole('button', { name: 'Open sidebar' });
  await expect(opener).toHaveAttribute('aria-expanded', 'false');

  const openWithEnter = async () => {
    await page.keyboard.press('Enter');
    await expect(closeSidebar(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(opener).not.toBeFocused();
    await expect.poll(() => focusInSidebar(page)).toBe(true);
  };
  const expectClosedOnOpener = async () => {
    await expect(closeSidebar(page)).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
  };

  await opener.focus();
  await openWithEnter();
  expect(await rowsNotReachedByTab(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expectClosedOnOpener();

  await openWithEnter();
  await closeSidebar(page).focus();
  await page.keyboard.press('Enter');
  await expectClosedOnOpener();
});
