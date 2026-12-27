import { test, expect as baseExpect, type Locator, type Page } from '@playwright/test';
import { ABC, BUILT_IN_COUNT, addMusic, drop, file, goTo, listenForNotes, momentsOf, nav, notesHeard, openApp, openedScore, openSong, pieceName, playMoments, put, setSettings, sidebar, summary, toasts, toolbar, toolbarButton, type OK } from './helpers';
import { phoneLandscape, phonePortrait } from './phone';

const expect = baseExpect.configure({ timeout: 3_000 });

const SCREENS = [
  { name: 'Today', heading: /Today|Learn piano/ },
  { name: 'Library', heading: 'Library' },
  { name: 'Practice', heading: 'Practice' },
  { name: 'Course', heading: 'Course' },
  { name: 'Drills', heading: 'Drills' },
  { name: 'Free play', heading: 'Free play' },
  { name: 'Script editor', heading: 'Script editor' },
  { name: 'Progress', heading: 'Progress' },
  { name: 'Settings', heading: 'Settings' },
];
const NO_MATCH = 'Nothing matches. Try clearing the search.';
const COULD_NOT_OPEN = 'Could not open that piece.';
const READS = ['get', 'getAll', 'getAllKeys', 'openCursor', 'openKeyCursor', 'count'];
const APP = 'https://duetkeys.pages.dev';

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search pieces' });
const openButton = (page: Page) => sidebar(page).getByRole('button', { name: 'Open sidebar' });
const closeButton = (page: Page) => sidebar(page).getByRole('button', { name: 'Close sidebar' });
const pieces = (page: Page) => page.getByRole('navigation', { name: 'Pieces' });
const group = (page: Page, name: 'Recent' | 'My music' | 'Built-in') => pieces(page).getByRole('group', { name, exact: true });
const piece = (page: Page, from: 'Recent' | 'My music' | 'Built-in', title: string) => group(page, from).getByRole('button', { name: new RegExp(`^${title}`) });
const screens = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button');
const github = (page: Page) => sidebar(page).getByRole('link', { name: 'Duetkeys on GitHub' });
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page, name: string | RegExp) => main(page).getByRole('heading', { level: 1, name, exact: true });
const box = async (target: Locator) => (await target.boundingBox())!;

const shown = (target: Locator) =>
  target.evaluate(
    (element) =>
      new Promise<boolean>((resolve) => {
        new IntersectionObserver(([entry], observer) => {
          observer.disconnect();
          resolve(entry.intersectionRatio >= 0.99);
        }).observe(element);
      }),
  );

async function wheelTo(page: Page, row: Locator, previous: Locator) {
  const from = await box(previous);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await expect(async () => {
    if (!(await shown(row))) await page.mouse.wheel(0, 60);
    await expect(row).toBeInViewport({ ratio: 0.99, timeout: 200 });
  }).toPass({ timeout: 3_000 });
}

async function importTune(page: Page, composer: string) {
  await drop(page, { path: file('little.abc', ABC), type: 'text/vnd.abc' });
  await summary(page).getByLabel('Composer').fill(composer);
  await summary(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(summary(page)).toBeHidden();
}

const seedTakes = (page: Page, oldestFirst: string[]) =>
  put(
    page,
    'sessions',
    oldestFirst.map((scoreId, i) => ({
      scoreId,
      scoreTitle: scoreId,
      startedAt: Date.now() - (oldestFirst.length - i) * 60_000,
      durationSec: 30,
      mode: 'wait',
      hands: 'R',
      tempoFactor: 1,
      source: 'virtual',
      accuracy: 1,
      timing: 1,
      dynamics: null,
      notesPlayed: 10,
    })),
  );

const allowBrokenReads = (page: Page) =>
  page.addInitScript((reads) => {
    for (const source of [IDBIndex.prototype, IDBObjectStore.prototype] as unknown as Record<string, (...args: unknown[]) => unknown>[]) {
      for (const method of reads) {
        const read = source[method];
        source[method] = function (this: IDBIndex | IDBObjectStore, ...args: unknown[]) {
          const store = 'objectStore' in this ? this.objectStore : this;
          const broken = JSON.parse(sessionStorage.getItem('broken') ?? 'null') as { store: string; methods: string[] } | null;
          if (broken?.store !== store.name || !broken.methods.includes(method)) return read.apply(this, args);
          Object.assign(window, { readFailed: true });
          throw new DOMException('Cannot be read', 'UnknownError');
        };
      }
    }
  }, READS);

const breakReads = (page: Page, store: string, methods: string[]) =>
  page.evaluate((broken) => sessionStorage.setItem('broken', JSON.stringify(broken)), { store, methods });

const readFailed = (page: Page) => page.evaluate(() => 'readFailed' in window);

test('AC1 at 1024 px every screen has the sidebar on the left in place of the top bar and marks the current one', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await openApp(page);
  await expect(sidebar(page)).toBeVisible();
  for (const screen of SCREENS) {
    await nav(page, screen.name).click();
    await expect(heading(page, screen.heading)).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    await expect(search(page)).toBeVisible();
    await expect(addMusic(page)).toBeVisible();
    await expect(group(page, 'Built-in').getByRole('button')).toHaveCount(BUILT_IN_COUNT);
    await expect(screens(page)).toHaveCount(SCREENS.length);
    for (const { name } of SCREENS) await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true })).toBeAttached();
    await expect(github(page)).toBeAttached();
    await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')).toHaveText([screen.name]);
    const side = await box(sidebar(page));
    expect(side.x).toBe(0);
    expect((await box(main(page))).x).toBeGreaterThanOrEqual(side.x + side.width - 1);
  }
});

test('AC1 at 1200x500 every row of the sidebar can be reached while search and Add music stay in view', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 500 });
  await openApp(page);
  await expect(sidebar(page)).toBeVisible();
  await expect(group(page, 'Built-in').getByRole('button')).toHaveCount(BUILT_IN_COUNT);
  const searchTop = (await box(search(page))).y;
  const addTop = (await box(addMusic(page))).y;
  const rows = [...(await pieces(page).getByRole('button').all()), ...(await screens(page).all()), github(page)];
  await expect(rows[0]).toBeInViewport({ ratio: 0.99 });
  for (let i = 1; i < rows.length; i++) await wheelTo(page, rows[i], rows[i - 1]);
  await expect(search(page)).toBeInViewport({ ratio: 0.99 });
  await expect(addMusic(page)).toBeInViewport({ ratio: 0.99 });
  expect((await box(search(page))).y).toBe(searchTop);
  expect((await box(addMusic(page))).y).toBe(addTop);
});

for (const { where, device } of [
  { where: 'docked at 1440x900', device: { viewport: { width: 1440, height: 900 } } },
  { where: 'docked at 1280x720', device: { viewport: { width: 1280, height: 720 } } },
  { where: 'over the page by touch at 768x1024', device: { ...phonePortrait, viewport: { width: 768, height: 1024 } } },
]) {
  const touch = 'hasTouch' in device;

  test.describe(`screens pinned ${where}`, () => {
    test.use(device);

    test(`AC1 ${where} every screen and the GitHub link stay in view while only the pieces scroll`, async ({ page }) => {
      await openApp(page);
      await expect(sidebar(page)).toBeVisible();
      await importTune(page, 'Nadia Testa');
      await seedTakes(page, ['builtin-mary-R', 'builtin-ode-R', 'builtin-twinkle-R', 'builtin-frere-R', 'builtin-jingle-R']);
      await openApp(page);
      if (touch) await openButton(page).tap();
      await expect(group(page, 'Recent').getByRole('button')).toHaveCount(5);
      await expect(group(page, 'My music').getByRole('button')).toHaveCount(1);
      await expect(screens(page)).toHaveCount(SCREENS.length);
      const pinned = [...(await screens(page).all()), github(page)];
      for (const row of pinned) await expect(row).toBeInViewport({ ratio: 0.99 });
      const rows = await pieces(page).getByRole('button').all();
      await expect(rows[0]).toBeInViewport({ ratio: 0.99 });
      expect((await Promise.all(rows.map(shown))).filter(Boolean).length).toBeGreaterThanOrEqual(3);
      const before = await Promise.all(pinned.map(box));
      const last = group(page, 'Built-in').getByRole('button').last();
      if (touch) await last.scrollIntoViewIfNeeded();
      else for (let i = 1; i < rows.length; i++) await wheelTo(page, rows[i], rows[i - 1]);
      await expect(last).toBeInViewport({ ratio: 0.99 });
      expect(await Promise.all(pinned.map(box))).toEqual(before);
    });
  });
}

test('AC3 search leaves the pieces whose title or composer matches, says when none does and brings the groups back', async ({ page }) => {
  await openApp(page);
  await expect(sidebar(page)).toBeVisible();
  await importTune(page, 'Nadia Testa');
  await seedTakes(page, ['builtin-mary-R']);
  await openApp(page);
  await expect(piece(page, 'Recent', 'Mary Had a Little Lamb')).toBeVisible();

  await search(page).fill('beethoven');
  await expect(pieces(page).getByRole('button')).toHaveCount(2);
  await expect(piece(page, 'Built-in', 'Ode to Joy')).toBeVisible();
  await expect(piece(page, 'Built-in', 'Für Elise')).toBeVisible();
  await expect(group(page, 'Recent')).toBeHidden();
  await expect(group(page, 'My music')).toBeHidden();

  await search(page).fill('twinkle');
  await expect(pieces(page).getByRole('button')).toHaveCount(1);
  await expect(piece(page, 'Built-in', 'Twinkle')).toBeVisible();

  await search(page).fill('nadia');
  await expect(pieces(page).getByRole('button')).toHaveCount(1);
  await expect(piece(page, 'My music', 'Little tune')).toBeVisible();

  await search(page).fill('zzzz');
  await expect(sidebar(page).getByText(NO_MATCH)).toBeVisible();
  await expect(pieces(page).getByRole('button')).toHaveCount(0);
  await expect(screens(page)).toHaveCount(SCREENS.length);

  await search(page).fill('');
  await expect(sidebar(page).getByText(NO_MATCH)).toBeHidden();
  await expect(piece(page, 'Recent', 'Mary Had a Little Lamb')).toBeVisible();
  await expect(piece(page, 'My music', 'Little tune')).toBeVisible();
  await expect(group(page, 'Built-in').getByRole('button')).toHaveCount(BUILT_IN_COUNT);
});

test('AC3 AC4 a piece chosen in the sidebar opens its one version and is marked in the list', async ({ page }) => {
  await openApp(page);
  for (const [title, id] of [
    ['Ode to Joy', 'builtin-ode-full'],
    ['Mary Had a Little Lamb', 'builtin-mary-easy'],
  ]) {
    await goTo(page, 'today');
    await piece(page, 'Built-in', title).click();
    await expect(pieceName(page)).toHaveText(title);
    expect((await openedScore(page)).id).toBe(id);
    await goTo(page, 'today');
    await expect(piece(page, 'Built-in', title)).toHaveAttribute('aria-current', 'true');
    await expect(pieces(page).locator('[aria-current="true"]')).toHaveCount(1);
  }
});

test('AC3 a piece practised on an old version opens its one version from Recent and is marked in the list', async ({ page }) => {
  await openApp(page);
  await seedTakes(page, ['builtin-ode-R', 'builtin-ode-easy']);
  await openApp(page);
  await piece(page, 'Recent', 'Ode to Joy').click();
  await expect(pieceName(page)).toHaveText('Ode to Joy');
  expect((await openedScore(page)).id).toBe('builtin-ode-full');
  await goTo(page, 'today');
  await expect(piece(page, 'Recent', 'Ode to Joy')).toHaveAttribute('aria-current', 'true');
  await expect(piece(page, 'Built-in', 'Ode to Joy')).toHaveAttribute('aria-current', 'true');
});

test('AC8 a lesson piece chosen again in the sidebar stays open and still counts for the lesson', async ({ page }) => {
  const lesson = () => page.locator('.lesson-node').nth(5);
  const title = 'Twinkle, Twinkle, Little Star';
  await openApp(page);
  await nav(page, 'Course').click();
  await lesson().getByRole('button').click();
  await page.getByRole('button', { name: 'Play the piece' }).click();
  await expect(pieceName(page)).toHaveText(title);
  await goTo(page, 'progress');
  await expect(piece(page, 'Built-in', 'Twinkle')).toHaveAttribute('aria-current', 'true');
  await piece(page, 'Built-in', 'Twinkle').click();
  await expect(pieceName(page)).toHaveText(title);

  await toolbarButton(page, 'Wait').click();
  await toolbarButton(page, 'Right').click();
  await toolbarButton(page, 'Start').click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
  await playMoments(page, await momentsOf(page, ['R']));
  await expect(page.getByRole('dialog', { name: 'Take results' })).toBeVisible({ timeout: 10_000 });

  await toolbarButton(page, 'Menu').click();
  await nav(page, 'Course').click();
  await expect(lesson().getByText(/^\d{1,3} \/ 100$/)).toBeVisible();
});

test('AC2 a judged take puts the piece first in Recent without a reload, and a finished Listen run adds nothing', async ({ page }) => {
  await openApp(page);
  await seedTakes(page, ['builtin-ode-R']);
  await openSong(page, 'builtin-mary-easy');
  await toolbarButton(page, 'Right').click();
  await toolbarButton(page, 'Start').click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
  await playMoments(page, [[64]]);
  await toolbarButton(page, 'Stop').click();
  await expect(page.getByRole('dialog', { name: 'Take results' })).toBeVisible();

  const recent = group(page, 'Recent').getByRole('button');
  await toolbarButton(page, 'Menu').click();
  await expect(recent).toHaveText(['Mary Had a Little Lamb', 'Ode to Joy']);

  await piece(page, 'Recent', 'Ode to Joy').click();
  await expect(pieceName(page)).toHaveText('Ode to Joy');
  await toolbarButton(page, 'Listen').click();
  for (let bar = 0; bar < 20; bar++) await page.keyboard.press('ArrowRight');
  await toolbarButton(page, 'Start').click();
  await expect(toolbarButton(page, 'Stop')).toBeVisible();
  await expect(toolbarButton(page, 'Start')).toBeVisible({ timeout: 20_000 });
  await toolbarButton(page, 'Menu').click();
  await expect(recent).toHaveText(['Mary Had a Little Lamb', 'Ode to Joy']);
});

test.describe('docked sidebar by touch at 1024x768', () => {
  test.use({ ...phonePortrait, viewport: { width: 1024, height: 768 } });

  test('AC1 touch at 1024x768: a swipe reaches every row, and everything below the search scrolls together', async ({ page }) => {
    await openApp(page);
    await expect(group(page, 'Built-in').getByRole('button')).toHaveCount(BUILT_IN_COUNT);
    const rows = [...(await pieces(page).getByRole('button').all()), ...(await screens(page).all()), github(page)];
    await expect(rows[0]).toBeInViewport({ ratio: 0.99 });
    const tops = async () => Promise.all([search(page), rows[0], screens(page).first()].map(async (part) => (await box(part)).y));
    const before = await tops();
    const panel = await box(sidebar(page));
    const touch = await page.context().newCDPSession(page);
    const swipeUp = async () => {
      const start = Date.now() / 1000;
      const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', seconds: number, ...fromTop: number[]) =>
        touch.send('Input.dispatchTouchEvent', { type, timestamp: start + seconds, touchPoints: fromTop.map((share) => ({ x: panel.x + panel.width / 2, y: panel.height * share })) });
      await at('touchStart', 0, 0.7);
      await at('touchMove', 0.1, 0.62);
      await at('touchMove', 0.2, 0.55);
      await at('touchMove', 0.6, 0.55);
      await at('touchEnd', 0.7);
    };
    for (const row of rows) {
      await expect(async () => {
        if (!(await shown(row))) await swipeUp();
        await expect(row).toBeInViewport({ ratio: 0.99, timeout: 200 });
      }).toPass({ timeout: 5_000 });
    }
    const after = await tops();
    expect(after[0]).toBe(before[0]);
    expect(before[1] - after[1]).toBeGreaterThan(0);
    expect(Math.abs(before[1] - after[1] - (before[2] - after[2]))).toBeLessThanOrEqual(1);
  });
});

test('AC5 a piece that cannot be read says so and the screen stays where it was', async ({ page }) => {
  await allowBrokenReads(page);
  await openApp(page);
  await expect(sidebar(page)).toBeVisible();
  await importTune(page, 'Nadia Testa');
  await nav(page, 'Progress').click();
  await expect(heading(page, 'Progress')).toBeVisible();
  await breakReads(page, 'scores', ['get']);
  await piece(page, 'My music', 'Little tune').click();
  await expect(toasts(page)).toContainText(COULD_NOT_OPEN);
  expect(await readFailed(page)).toBe(true);
  await expect(heading(page, 'Progress')).toBeVisible();
  await expect(nav(page, 'Progress')).toHaveAttribute('aria-current', 'page');
  await expect(toolbar(page)).toHaveCount(0);
});

for (const { store, what, kept, keptTitle, gone } of [
  { store: 'scores', what: 'list of imported pieces', kept: 'Recent', keptTitle: 'Mary Had a Little Lamb', gone: 'My music' },
  { store: 'sessions', what: 'history', kept: 'My music', keptTitle: 'Little tune', gone: 'Recent' },
] as const) {
  test(`AC5 the built-in pieces still show when the ${what} cannot be read`, async ({ page }) => {
    await allowBrokenReads(page);
    await openApp(page);
    await expect(sidebar(page)).toBeVisible();
    await importTune(page, 'Nadia Testa');
    await seedTakes(page, ['builtin-mary-R']);
    await breakReads(page, store, READS);
    await openApp(page);
    await expect(group(page, 'Built-in').getByRole('button')).toHaveCount(BUILT_IN_COUNT);
    await expect.poll(() => readFailed(page)).toBe(true);
    await expect(piece(page, kept, keptTitle)).toBeVisible();
    await expect(group(page, gone)).toBeHidden();
  });
}

test('AC6 collapsing leaves a rail with the menu and add buttons, the page takes the width and the choice survives a reload', async ({ page }) => {
  await openApp(page);
  await expect(sidebar(page)).toBeVisible();
  await expect(search(page)).toBeVisible();
  const docked = await box(sidebar(page));
  const before = await box(main(page));

  const expectRail = async () => {
    await expect(openButton(page)).toBeVisible();
    await expect(addMusic(page)).toBeVisible();
    await expect(search(page)).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    const rail = await box(sidebar(page));
    const after = await box(main(page));
    expect(rail.width).toBeLessThanOrEqual(80);
    expect(Math.abs(after.x - rail.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.width - before.width - (docked.width - rail.width))).toBeLessThanOrEqual(1);
  };

  await closeButton(page).click();
  await expectRail();
  await openApp(page);
  await expectRail();

  await openButton(page).click();
  await expect(search(page)).toBeVisible();
  await openApp(page);
  await expect(search(page)).toBeVisible();
  expect(await box(main(page))).toEqual(before);

  await closeButton(page).click();
  await page.reload();
  await expectRail();
});

for (const { input, device } of [
  { input: 'mouse at 1023 px', device: { viewport: { width: 1023, height: 700 } } },
  { input: 'touch at 768x1024', device: { ...phonePortrait, viewport: { width: 768, height: 1024 } } },
]) {
  const touch = 'hasTouch' in device;

  test.describe(`tablet with ${input}`, () => {
    test.use(device);

    test(`AC7 ${input}: the rail opens over the page without moving it and closes on a choice, Escape or outside`, async ({ page }) => {
      const press = (target: Locator) => (touch ? target.tap() : target.click());
      const { width, height } = device.viewport;
      await openApp(page);
      await expect(openButton(page)).toBeVisible();
      await expect(addMusic(page)).toBeVisible();
      await expect(search(page)).toBeHidden();
      const rail = await box(sidebar(page));
      const before = await box(main(page));
      expect(rail.width).toBeLessThanOrEqual(80);

      const open = async () => {
        await press(openButton(page));
        await expect(search(page)).toBeVisible();
      };
      const expectClosed = async () => {
        await expect(search(page)).toBeHidden();
        await expect(openButton(page)).toBeVisible();
      };

      await open();
      if (touch) await expect(search(page)).not.toBeFocused();
      const field = await box(search(page));
      expect(field.x + field.width).toBeGreaterThan(before.x);
      expect(await box(main(page))).toEqual(before);
      await page.keyboard.press('Escape');
      await expectClosed();

      await open();
      if (touch) await page.touchscreen.tap(width - 10, height / 2);
      else await page.mouse.click(width - 10, height / 2);
      await expectClosed();

      await open();
      await press(nav(page, 'Progress'));
      await expect(heading(page, 'Progress')).toBeVisible();
      await expectClosed();

      await open();
      await press(piece(page, 'Built-in', 'Ode to Joy'));
      await expect(toolbar(page)).toBeVisible();
      await expect(search(page)).toBeHidden();

      if (!touch) {
        await page.setViewportSize({ width: 600, height });
        await goTo(page, 'today');
        await expectClosed();
      }
    });
  });
}

test('AC14 in Free play with the sidebar docked the whole keyboard is visible and its keys fit the space left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openApp(page);
  await expect(sidebar(page)).toBeVisible();
  await setSettings(page, { range: { low: 21, high: 108 } });
  await nav(page, 'Free play').click();
  await expect(heading(page, 'Free play')).toBeVisible();
  await listenForNotes(page);
  await expect(nav(page, 'Free play')).toBeFocused();
  await page.keyboard.press('d');
  await expect.poll(() => notesHeard(page)).toBe(1);
  const keyboard = page.getByRole('group', { name: /Piano keyboard/ });
  await keyboard.scrollIntoViewIfNeeded();
  await expect(keyboard).toBeInViewport({ ratio: 0.99 });
  const narrowestWhiteKey = () =>
    keyboard.evaluate((e) =>
      Math.min(
        ...[...e.querySelectorAll('[aria-label]')].filter((key) => !key.getAttribute('aria-label')!.includes('♯')).map((key) => key.getBoundingClientRect().width),
      ),
    );
  await expect.poll(narrowestWhiteKey).toBeGreaterThanOrEqual(22);
  const space = await box(main(page));
  const keys = await box(keyboard);
  const side = await box(sidebar(page));
  expect(space.x).toBeGreaterThanOrEqual(side.width - 1);
  expect(keys.x).toBeGreaterThanOrEqual(space.x);
  expect(keys.x + keys.width).toBeLessThanOrEqual(space.x + space.width);
  expect(await main(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});

for (const [orientation, device] of [
  ['portrait', phonePortrait],
  ['landscape', phoneLandscape],
] as const) {
  test.describe(`phone ${orientation} without sidebar`, () => {
    test.use(device);

    test(`AC15 ${orientation}: the menu, Practice and Library are as before, with no sidebar`, async ({ page }) => {
      await openApp(page);
      await expect(sidebar(page)).toHaveCount(0);
      await expect(screens(page)).toHaveText(['Today', 'Library', 'Practice', 'Free play', 'More']);
      await nav(page, 'Library').click();
      await expect(heading(page, 'Library')).toBeVisible();
      await expect(main(page).getByRole('button', { name: 'Import a file' })).toBeVisible();
      await expect(sidebar(page)).toHaveCount(0);
      await openSong(page, 'builtin-ode-R');
      await expect(nav(page, 'Library')).not.toBeInViewport();
      await expect(sidebar(page)).toHaveCount(0);
      await toolbarButton(page, 'Menu').tap();
      await expect(nav(page, 'Library')).toBeInViewport();
      await expect(sidebar(page)).toHaveCount(0);
    });
  });
}

for (const [where, use, link] of [
  ['sidebar', { viewport: { width: 1024, height: 720 } }, github],
  ['phone header in landscape', phoneLandscape, (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Duetkeys on GitHub' })],
] as const) {
  test.describe(() => {
    test.use(use);
    test(`the GitHub link in the ${where} opens the fork`, async ({ page }) => {
      await openApp(page);
      await expect(link(page)).toHaveAttribute('href', 'https://github.com/JoaoAnt42/duetkeys');
    });
  });
}

const headlines = (text: string) =>
  [...text.matchAll(/(?:<title>|<h1[^>]*>|class="brand"[^>]*>|(?:og:site_name|og:title|twitter:title|application-name|apple-mobile-web-app-title|og:image:alt)" content="|^# )([^<"\n]*)/gm)].map(
    (match) => match[1],
  );

const ownAddresses = (text: string) => {
  const found = [...text.matchAll(/(?:rel="canonical" href="|(?:og:url|og:image|twitter:image)" content="|^- (?:App|How it works|Comparison[^:\n]*): |^> \w+ \()([^\s")]+)/gm)].map(
    (match) => match[1],
  );
  for (const [, json] of text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))
    JSON.parse(json, (key, value) => {
      if (['url', 'item', 'image', 'screenshot'].includes(key)) found.push(String(value));
      return value;
    });
  return found;
};

for (const path of ['/', '/llms.txt', '/learn-piano-free/', '/alternatives/', '/yousician-alternative/', '/synthesia-alternative/', '/simply-piano-alternative/', '/flowkey-alternative/']) {
  test(`${path} is Duetkeys at its own address, with its own source and a credit to the original`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    const text = await response.text();
    expect(text).toContain('github.com/JoaoAnt42/duetkeys');
    expect(text).not.toContain('github.com/JoaoAnt42/OpenKeys');
    expect(text).toContain('Paul Joshi');
    expect(text).toContain('github.com/PaulJoshi/OpenKeys');
    expect(text).toContain('Duetkeys');
    expect(headlines(text).filter((headline) => headline.includes('OpenKeys'))).toEqual([]);
    expect(text).toContain(path === '/llms.txt' ? `App: ${APP}/` : `rel="canonical" href="${APP}${path}"`);
    expect(ownAddresses(text).filter((address) => address.includes('openkeys.live'))).toEqual([]);
  });
}

test('robots.txt and the sitemap point only at the public address', async ({ request }) => {
  for (const path of ['/robots.txt', '/sitemap.xml']) {
    const text = await (await request.get(path)).text();
    const addresses = [...text.matchAll(/(?:Sitemap: |<loc>)([^\s<]+)/g)].map((match) => match[1]);
    expect(addresses).not.toHaveLength(0);
    expect(addresses.filter((address) => !address.startsWith(`${APP}/`))).toEqual([]);
  }
});

test('the installed app is named Duetkeys', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.short_name).toBe('Duetkeys');
  expect(manifest.name).toContain('Duetkeys');
  expect(manifest.name).not.toContain('OpenKeys');
});

test('About in Settings credits Paul Joshi and links to the original', async ({ page }) => {
  await openApp(page);
  await goTo(page, 'settings');
  await page.getByRole('tab', { name: 'About' }).click();
  await expect(main(page)).toContainText('Paul Joshi');
  await expect(main(page).locator('a[href="https://github.com/PaulJoshi/OpenKeys"]')).toBeVisible();
  await expect(main(page).getByRole('heading', { name: 'About Duetkeys' })).toBeVisible();
});
