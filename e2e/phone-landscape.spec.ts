import { test, expect as baseExpect, type Locator, type Page } from '@playwright/test';
import { goTo, openApp, openSong, playMoments, setSettings, stubSilentMic, toolbar, toolbarButton as button, toolbarSelect as select, type OK } from './helpers';
import { LANDSCAPE, PORTRAIT, phoneLandscape, phonePortrait } from './phone';

const expect = baseExpect.configure({ timeout: 3000 });

type Rect = [x: number, y: number, width: number, height: number];

async function openPiece(page: Page, title: string, variant: string, request: object = {}) {
  await openSong(page, title, variant);
  await reopenWith(page, request);
}

async function reopenWith(page: Page, request: object) {
  await goTo(page, 'library');
  await expect(toolbar(page)).toHaveCount(0);
  await page.evaluate((r) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().set(r), request);
  await goTo(page, 'practice');
  await expect(page.locator('.sheet-wrap .osmd-host g.staffline').first()).toBeAttached({ timeout: 15_000 });
}

const openTwoHands = (page: Page, request: object = {}) => openPiece(page, 'Ode to Joy', 'Easy', request);

async function rect(locator: Locator): Promise<Rect> {
  const b = (await locator.boundingBox())!;
  return [b.x, b.y, b.width, b.height];
}

const spill = ([x, y, w, h]: Rect, [ox, oy, ow, oh]: Rect) => Math.max(0, ox - x, oy - y, x + w - (ox + ow), y + h - (oy + oh));

const UNNAMED: Rect = [0, 0, 1e6, 1e6];

const systemWithNames = (page: Page, which: 'first' | 'cursor') =>
  page.locator('.sheet-wrap').evaluate(
    (wrap, { which, UNNAMED }) => {
      const boxes = (selector: string) => [...wrap.querySelectorAll(selector)].map((e) => e.getBoundingClientRect());
      const staves = boxes('.osmd-host g.staffline');
      let upper = 0;
      if (which === 'cursor') {
        const [cursor] = boxes('.osmd-host img[id^="cursorImg"]');
        upper = staves.findIndex((staff, i) => i % 2 === 1 && staff.bottom >= cursor.top + cursor.height / 2) - 1;
      }
      const [top, bottom, below] = staves.slice(upper, upper + 3);
      const names = boxes('.osmd-host + svg rect[rx]').filter((name) => name.top >= top.top && name.top < (below?.top ?? Infinity));
      if (!names.length) return UNNAMED;
      const parts = [top, bottom, ...names];
      const x = Math.min(...parts.map((r) => r.left));
      const y = Math.min(...parts.map((r) => r.top));
      return [x, y, Math.max(...parts.map((r) => r.right)) - x, Math.max(...parts.map((r) => r.bottom)) - y] as Rect;
    },
    { which, UNNAMED },
  );

const firstSystem = (page: Page) => systemWithNames(page, 'first');

const outsideSheet = async (page: Page, which: 'first' | 'cursor') => spill(await systemWithNames(page, which), await rect(page.locator('.sheet-wrap')));

const engraving = (page: Page) =>
  page.locator('.sheet-wrap').evaluate((wrap) => {
    const boxes = (selector: string, root: Element = wrap) => [...root.querySelectorAll(selector)].map((e) => e.getBoundingClientRect());
    const staves = boxes('.osmd-host g.staffline');
    const names = boxes('.osmd-host + svg rect[rx]');
    const [first, second] = boxes('.vf-measure > path', wrap.querySelector('.osmd-host g.staffline')!);
    let cover = 0;
    for (let upper = 0; upper < staves.length; upper += 2) {
      const system = names.filter((n) => n.top >= staves[upper].top && n.top < (staves[upper + 2]?.top ?? Infinity));
      system.forEach((a, i) => {
        for (const b of system.slice(i + 1)) {
          const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          cover = Math.max(cover, (width * height) / Math.min(a.width * a.height, b.width * b.height));
        }
      });
    }
    return { staffLineGap: second.top - first.top, cover, names: names.length };
  });

const narrowestWhiteKey = (page: Page) => page.locator('.keyboard .key.white').evaluateAll((keys) => Math.min(...keys.map((k) => k.getBoundingClientRect().width)));

const coveredPoints = (page: Page, [x, y, w, h]: Rect, owner: string) =>
  page.evaluate(
    ({ x, y, w, h, owner }) =>
      [0.02, 0.5, 0.98]
        .flatMap((fx) => [0.03, 0.5, 0.97].map((fy) => [Math.round(x + w * fx), Math.round(y + h * fy)]))
        .flatMap(([px, py]) => {
          const hit = document.elementFromPoint(px, py);
          return hit?.closest(owner) ? [] : [`${px},${py} is ${hit ? hit.getAttribute('class') || hit.tagName : 'off screen'}`];
        }),
    { x, y, w, h, owner },
  );

const keysOffScreen = (page: Page) =>
  page.evaluate(() => {
    const { notes } = (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().score;
    return [...new Set(notes.map((n) => n.midi))].filter((midi) => {
      const key = document.querySelector(`.keyboard [data-midi="${midi}"]`);
      if (!key) return true;
      const r = key.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height * 0.8);
      return !r.width || r.left < -0.5 || r.right > window.innerWidth + 0.5 || r.bottom > window.innerHeight + 0.5 || hit?.closest('[data-midi]') !== key;
    });
  });

const playFirstBarOnTime = (page: Page) =>
  page.evaluate(() => {
    const { runtime, useApp } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    for (const { midi, startBeat } of useApp.getState().score.notes.filter((n) => n.hand !== 'L' && n.startBeat < 4)) {
      const time = runtime.engine.player.timeline.timeAt(startBeat);
      runtime.bus.push({ kind: 'noteOn', midi, time, velocity: 0.6, confidence: 1, source: 'virtual' });
      runtime.bus.push({ kind: 'noteOff', midi, time: time + 0.2, velocity: 0, confidence: 1, source: 'virtual' });
    }
  });

const pressedKeys = (page: Page) => page.locator('.keyboard .key:is([aria-pressed="true"], .down, .hit, .wrong)');

async function expectChoicesHidden(page: Page, chosenMode: string) {
  await expect(button(page, chosenMode)).toBeHidden();
  await expect(button(page, 'Right')).toBeHidden();
  await expect(select(page, 'Mode')).toBeHidden();
  await expect(select(page, 'Hands')).toBeHidden();
  await expect(button(page, 'Options')).toBeHidden();
}

async function expectChoicesBack(page: Page) {
  await button(page, 'Stop').click();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Start')).toBeVisible();
  await expect(select(page, 'Mode')).toBeVisible();
  await expect(select(page, 'Hands')).toBeVisible();
  await expect(button(page, 'Options')).toBeVisible();
}

test.use({ serviceWorkers: 'block' });

test.describe(() => {
  test.use(phoneLandscape);

  test('AC5 the first system of a two-hand piece is fully visible in the Both view', async ({ page }) => {
    await openTwoHands(page);
    const screen: Rect = [0, 0, LANDSCAPE.width, LANDSCAPE.height];
    await expect.poll(async () => spill(await firstSystem(page), await rect(page.locator('.sheet-wrap')))).toBeLessThanOrEqual(1);
    expect(spill(await firstSystem(page), screen)).toBeLessThanOrEqual(1);
  });

  test('AC5 the falling notes and keys sit beside the sheet without overlapping it', async ({ page }) => {
    await openTwoHands(page);
    const [sheetX, , sheetWidth] = await rect(page.locator('.sheet-wrap'));
    const falling = await rect(page.locator('.falling-wrap canvas'));
    const keys = await rect(page.locator('.keyboard'));
    expect(falling[0]).toBeGreaterThanOrEqual(sheetX + sheetWidth - 1);
    expect(keys[0]).toBeGreaterThanOrEqual(sheetX + sheetWidth - 1);
    expect(falling[1] + falling[3]).toBeLessThanOrEqual(keys[1] + 1);
    const screen: Rect = [0, 0, LANDSCAPE.width, LANDSCAPE.height];
    expect(spill(falling, screen)).toBeLessThanOrEqual(1);
    expect(spill(keys, screen)).toBeLessThanOrEqual(1);
  });

  test('AC5 nothing covers the first system, the falling notes or the keys', async ({ page }) => {
    await openTwoHands(page);
    await expect.poll(async () => coveredPoints(page, await firstSystem(page), '.sheet-wrap')).toEqual([]);
    expect(await coveredPoints(page, await rect(page.locator('.falling-wrap canvas')), '.falling-wrap')).toEqual([]);
    expect(await coveredPoints(page, await rect(page.locator('.keyboard .keys')), '.keyboard')).toEqual([]);
  });

  for (const [title, variant] of [['Ode to Joy', 'Easy'], ['Für Elise', 'Full']]) {
    test(`AC6 falling notes and keyboard line up and every note has a key: ${title}`, async ({ page }) => {
      await openPiece(page, title, variant, { practicePreset: { hands: 'both' } });
      await expect(page.locator('.falling-wrap canvas')).toBeVisible();
      const [notesX, , notesWidth] = await rect(page.locator('.falling-wrap canvas'));
      const [keysX, , keysWidth] = await rect(page.locator('.keyboard .keys'));
      expect(Math.abs(notesX - keysX)).toBeLessThanOrEqual(1);
      expect(Math.abs(notesWidth - keysWidth)).toBeLessThanOrEqual(1);
      expect(await keysOffScreen(page)).toEqual([]);
    });
  }

  test('AC6 the white keys are at least 22 px wide for the right hand of Ode to Joy', async ({ page }) => {
    await openTwoHands(page);
    await expect.poll(() => narrowestWhiteKey(page)).toBeGreaterThanOrEqual(22);
  });

  const openAtBar = async (page: Page, title: string, variant: string, bar: number) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPiece(page, title, variant, { pendingDrill: { start: bar - 1, end: bar, tempo: 1 } });
    await expect.poll(() => page.locator('.sheet-wrap').evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  };

  test("AC5 past the first system, the cursor's system and its names stay in the sheet", async ({ page }) => {
    await openAtBar(page, 'Ode to Joy', 'Easy', 12);
    await expect.poll(() => outsideSheet(page, 'cursor')).toBeLessThanOrEqual(1);
  });

  test('AC5 a system too tall for the sheet still shows both of its staves', async ({ page }) => {
    await openAtBar(page, 'Gymnopédie', 'Full', 38);
    const cursor = page.locator('.sheet-wrap .osmd-host img[id^="cursorImg"]').first();
    await expect.poll(async () => spill(await rect(cursor), await rect(page.locator('.sheet-wrap')))).toBeLessThanOrEqual(1);
  });

  for (const source of ['mic', 'midi']) {
    test(`AC7 the Sheet view gives the keyboard's space to the sheet with ${source}, not with the on-screen piano`, async ({ page }) => {
      await openTwoHands(page);
      await setSettings(page, { view: 'sheet' });
      await expect(page.locator('.falling-wrap')).toHaveCount(0);
      await expect(page.locator('.keyboard')).toBeInViewport({ ratio: 1 });
      await setSettings(page, { inputSource: source });
      await expect(page.locator('.keyboard')).toBeHidden();
      await expect
        .poll(async () => {
          const [, y, , height] = await rect(page.locator('.sheet-wrap'));
          return LANDSCAPE.height - (y + height);
        })
        .toBeLessThanOrEqual(2);
      await setSettings(page, { inputSource: 'virtual' });
      await expect(page.locator('.keyboard')).toBeInViewport({ ratio: 1 });
    });
  }

  test.describe(() => {
    test.beforeEach(({ page }) => stubSilentMic(page));

    test('AC5 the first system still fits after rotating to landscape and while the mic message shows', async ({ page }) => {
      await page.setViewportSize(PORTRAIT);
      await openPiece(page, 'Gymnopédie', 'Full');
      await page.setViewportSize(LANDSCAPE);
      await expect.poll(() => outsideSheet(page, 'first')).toBeLessThanOrEqual(1);
      await setSettings(page, { inputSource: 'mic' });
      await expect(page.getByRole('button', { name: 'Turn on the microphone' })).toBeVisible();
      await expect.poll(() => outsideSheet(page, 'first')).toBeLessThanOrEqual(1);
    });

    test('AC5 at 640x320 with the mic message showing, the falling notes end at the top of the keys', async ({ page }) => {
      await page.setViewportSize({ width: 640, height: 320 });
      await openTwoHands(page);
      await setSettings(page, { inputSource: 'mic' });
      await expect(page.getByRole('button', { name: 'Turn on the microphone' })).toBeVisible();
      await expect
        .poll(async () => {
          const [, y, , height] = await rect(page.locator('.falling-wrap canvas'));
          const [, keysTop] = await rect(page.locator('.keyboard'));
          return Math.abs(y + height - keysTop);
        })
        .toBeLessThanOrEqual(2);
    });

    test('AC7 in the Sheet view with the mic on, the names cover each other no more than at full size', async ({ page }) => {
      await openPiece(page, 'Gymnopédie', 'Full');
      await setSettings(page, { view: 'sheet', inputSource: 'mic' });
      const turnOn = page.getByRole('button', { name: 'Turn on the microphone' });
      await turnOn.click();
      await expect(turnOn).toBeHidden();
      await reopenWith(page, {});
      await expect.poll(async () => (await engraving(page)).names).toBeGreaterThan(0);
      const fitted = await engraving(page);
      await page.setViewportSize({ width: LANDSCAPE.width, height: 900 });
      await expect.poll(async () => (await engraving(page)).staffLineGap).toBeCloseTo(10, 0);
      const fullSize = await engraving(page);
      expect(fitted.staffLineGap).toBeGreaterThanOrEqual(fullSize.staffLineGap / 2 - 0.1);
      expect(fitted.cover).toBeLessThanOrEqual(fullSize.cover + 0.01);
    });

    test('AC13 the message to turn the mic on is usable while it is off and leaves no space once it is on', async ({ page }) => {
      await openTwoHands(page);
      const stageWithoutMessage = (await rect(page.locator('.stage'))).map(Math.round);
      await setSettings(page, { inputSource: 'mic' });
      const turnOn = page.getByRole('button', { name: 'Turn on the microphone' });
      await expect(turnOn).toBeInViewport({ ratio: 1 });
      await turnOn.click();
      await expect(turnOn).toBeHidden();
      await expect.poll(async () => (await rect(page.locator('.stage'))).map(Math.round)).toEqual(stageWithoutMessage);
    });

    for (const [hands, note] of [['R', /accompaniment is muted in mic mode/], ['both', /Chord detection is approximate/]] as const) {
      test(`AC13 the other mic note is in Options, not on the practice screen: ${note.source}`, async ({ page }) => {
        await openTwoHands(page, { practicePreset: { hands } });
        await setSettings(page, { inputSource: 'mic' });
        await expect(page.getByRole('button', { name: 'Turn on the microphone' })).toBeVisible();
        await expect(page.getByText(note)).toBeHidden();
        await button(page, 'Options').click();
        await expect(page.getByRole('dialog', { name: 'Options' }).getByText(note)).toBeVisible();
      });
    }
  });

  test('AC14 rotating mid-take keeps the take running on the same sheet with no key stuck', async ({ page }) => {
    await openTwoHands(page);
    const sheet = page.locator('.sheet-wrap');
    await sheet.evaluate((e) => Object.assign(e, { beforeRotating: true }));
    const isSameSheet = () => sheet.evaluate((e) => 'beforeRotating' in e);
    await button(page, 'Start').click();
    await expect(button(page, 'Stop')).toBeVisible();
    await page.keyboard.down('KeyD');
    await expect(pressedKeys(page)).toHaveCount(1);
    for (const size of [PORTRAIT, LANDSCAPE]) {
      await page.setViewportSize(size);
      await expect(button(page, 'Stop')).toBeInViewport({ ratio: 1 });
      await expect(sheet).toBeInViewport();
      expect(await isSameSheet()).toBe(true);
    }
    await page.keyboard.up('KeyD');
    await expect(pressedKeys(page)).toHaveCount(0);
    await expect(page.locator('.practice')).toHaveClass(/\bplaying\b/);
  });

  test('AC14 a finger on an on-screen key while the phone rotates leaves no key stuck', async ({ page }) => {
    await openTwoHands(page);
    await button(page, 'Start').click();
    await expect(button(page, 'Stop')).toBeVisible();
    const [x, y, width, height] = await rect(page.locator('.keyboard [data-midi="64"]'));
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height * 0.8 }] });
    await expect(pressedKeys(page)).toHaveCount(1);
    await page.setViewportSize(PORTRAIT);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(pressedKeys(page)).toHaveCount(0);
    await expect(button(page, 'Stop')).toBeVisible();
  });
});

for (const [size, phone] of [['800x336', phoneLandscape], ['360x740', phonePortrait]] as const) {
  test.describe(() => {
    test.use(phone);

    test(`AC11 a take keeps Stop, the count-in and the feedback line, without Options, mode and hands at ${size}`, async ({ page }) => {
      await openTwoHands(page, { practicePreset: { mode: 'playalong' } });
      await setSettings(page, { countInBars: 1 });
      await button(page, 'Start').click();
      const countIn = page.locator('.count-in');
      await expect(countIn).toHaveText(/^[1-4]$/);
      await expect(countIn).toBeInViewport({ ratio: 1 });
      await expect(button(page, 'Stop')).toBeInViewport({ ratio: 1 });
      await expectChoicesHidden(page, 'Play along');
      const feedback = page.locator('.feedback-line');
      await expect(feedback).toContainText('Missed', { timeout: 8000 });
      await expect(feedback).toBeInViewport({ ratio: 0.9 });
      await expectChoicesBack(page);
    });

    test(`AC11 a loop drill keeps its current tempo on screen and raises it after a clean pass at ${size}`, async ({ page }) => {
      await openTwoHands(page, { pendingDrill: { start: 0, end: 0, tempo: 1 } });
      await button(page, 'Start').click();
      await expect(button(page, 'Stop')).toBeInViewport({ ratio: 1 });
      await playMoments(page, [[61]]);
      const shownTempo = (percent: string) => page.getByText(percent, { exact: true }).filter({ visible: true });
      await expect(shownTempo('60%')).toBeInViewport({ ratio: 0.9 });
      await playFirstBarOnTime(page);
      await expect(shownTempo('65%')).toBeInViewport({ ratio: 0.9, timeout: 10_000 });
      await expectChoicesHidden(page, 'Loop drill');
      await expectChoicesBack(page);
    });
  });
}

test.describe(() => {
  test.use(phonePortrait);
  test.beforeEach(({ page }) => stubSilentMic(page));

  test('AC13 at 360x740 the mic message is under the keys and the other mic note only in Options', async ({ page }) => {
    await openTwoHands(page, { practicePreset: { hands: 'R' } });
    await setSettings(page, { inputSource: 'mic' });
    const turnOn = page.getByRole('button', { name: 'Turn on the microphone' });
    await expect(turnOn).toBeInViewport({ ratio: 1 });
    const [, keysY, , keysHeight] = await rect(page.locator('.keyboard'));
    expect((await rect(turnOn))[1]).toBeGreaterThanOrEqual(keysY + keysHeight);
    const note = /accompaniment is muted in mic mode/;
    await expect(page.getByText(note)).toBeHidden();
    await button(page, 'Options').click();
    const options = page.getByRole('dialog', { name: 'Options' });
    await expect(options.getByText(note)).toBeVisible();
    await options.getByRole('button', { name: 'Close' }).click();
    await turnOn.click();
    await expect(turnOn).toBeHidden();
  });
});

const NAV_ITEMS = ['Today', 'Library', 'Practice', 'Course', 'Drills', 'Free play', 'Script editor', 'Progress', 'Settings', 'OpenKeys on GitHub'];
const TOOLBAR_CONTROLS = [
  'Start', 'Versus', 'Listen', 'Wait', 'Play along', 'Follow me', 'Loop drill', 'Left', 'Right', 'Both',
  'Tempo percent', 'Metronome', 'Keyboard shortcuts', 'Sheet', 'Both', 'Notes',
];
const STATUS_CONTROLS = ['Computer keys', 'MIDI keyboard', 'Microphone', 'Library'];

const DESKTOP: { width: number; height: number; readouts: string[]; boxes: Record<string, Rect> }[] = [
  {
    width: 1440,
    height: 800,
    readouts: ['meter', 'feedback-line', 'piece-name'],
    boxes: {
      'header.nav': [0, -56, 1440, 56],
      '.toolbar': [0, 0, 1440, 48],
      '.sheet-wrap': [0, 50, 1440, 289],
      '.falling-wrap': [0, 339, 1440, 289],
      '.keyboard': [0, 628, 1440, 124],
      '.status': [0, 752, 1440, 48],
    },
  },
  {
    width: 900,
    height: 700,
    readouts: ['meter', 'feedback-line', 'piece-name'],
    boxes: {
      'header.nav': [0, -56, 900, 56],
      '.toolbar': [0, 0, 900, 86],
      '.sheet-wrap': [0, 88, 900, 220],
      '.falling-wrap': [0, 308, 900, 220],
      '.keyboard': [0, 528, 900, 124],
      '.status': [0, 652, 900, 48],
    },
  },
  {
    width: 1200,
    height: 500,
    readouts: ['feedback-line', 'piece-name'],
    boxes: {
      'header.nav': [0, -56, 1200, 56],
      '.toolbar': [0, 0, 1200, 40],
      '.sheet-wrap': [0, 42, 1200, 177],
      '.falling-wrap': [0, 219, 1200, 177],
      '.keyboard': [0, 396, 1200, 64],
      '.status': [0, 460, 1200, 40],
    },
  },
];

const visibleControls = (page: Page, region: string) =>
  page.locator(region).evaluate((el) =>
    [...el.querySelectorAll('button, a, input, select')]
      .filter((c) => c.checkVisibility({ visibilityProperty: true }))
      .map((c) => c.getAttribute('aria-label') || c.textContent!.trim()),
  );

const visibleReadouts = (page: Page) =>
  page.locator('.status').evaluate((el) =>
    ['meter', 'feedback-line', 'piece-name'].filter((name) => el.querySelector(`.${name}`)?.checkVisibility({ visibilityProperty: true })),
  );

async function boxesMovedOver2px(page: Page, expected: Record<string, Rect>) {
  const moved: string[] = [];
  for (const [selector, box] of Object.entries(expected)) {
    const found = await rect(page.locator(selector));
    if (found.some((v, i) => Math.abs(v - box[i]) > 2)) moved.push(`${selector} ${found.map(Math.round)} was ${box}`);
  }
  return moved;
}

for (const { width, height, readouts, boxes } of DESKTOP) {
  test(`AC17 the menu, toolbar and practice layout are unchanged with a mouse at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    expect(await boxesMovedOver2px(page, { 'header.nav': [0, 0, width, 56] })).toEqual([]);
    expect(await visibleControls(page, 'header.nav')).toEqual(NAV_ITEMS);
    await openTwoHands(page);
    await page.mouse.move(width / 2, height / 2);
    await expect.poll(() => boxesMovedOver2px(page, boxes)).toEqual([]);
    expect(await visibleControls(page, '.toolbar')).toEqual(TOOLBAR_CONTROLS);
    expect(await visibleControls(page, '.status')).toEqual(STATUS_CONTROLS);
    expect(await visibleReadouts(page)).toEqual(readouts);
    await page.mouse.move(width / 2, 1);
    await expect.poll(() => boxesMovedOver2px(page, { 'header.nav': [0, 0, width, 56] })).toEqual([]);
  });
}
