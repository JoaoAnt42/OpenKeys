import { devices, expect as baseExpect, test, type Page } from '@playwright/test';
import { collectErrors, nav, openApp, openLevels, toasts } from './helpers';
import { phonePortrait } from './phone';

type WakeLockStub = { requests: string[]; refusing: boolean; live: () => number; drop: () => void };
type Stubbed = { __wakeLock?: WakeLockStub };

const expect = baseExpect.configure({ timeout: 3000 });

test.use(phonePortrait);

async function stubWakeLock(page: Page, { refusing = false } = {}) {
  await page.addInitScript((refusing) => {
    class Sentinel extends EventTarget {
      readonly type = 'screen';
      released = false;
      onrelease: ((e: Event) => void) | null = null;
      async release() {
        if (this.released) return;
        this.released = true;
        const event = new Event('release');
        this.dispatchEvent(event);
        this.onrelease?.(event);
      }
    }
    const sentinels: Sentinel[] = [];
    const held = () => sentinels.filter((s) => !s.released);
    const stub: WakeLockStub = {
      requests: [],
      refusing,
      live: () => held().length,
      drop: () => held().forEach((s) => void s.release()),
    };
    (window as unknown as Stubbed).__wakeLock = stub;
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        async request(type = 'screen') {
          stub.requests.push(type);
          if (stub.refusing || document.visibilityState !== 'visible') throw new DOMException('Wake lock refused', 'NotAllowedError');
          const sentinel = new Sentinel();
          sentinels.push(sentinel);
          return sentinel;
        },
      },
    });
  }, refusing);
}

const removeWakeLock = (page: Page) => page.addInitScript(() => delete (Navigator.prototype as { wakeLock?: unknown }).wakeLock);

const liveLocks = (page: Page) => page.evaluate(() => (window as unknown as Stubbed).__wakeLock!.live());
const requests = (page: Page) => page.evaluate(() => (window as unknown as Stubbed).__wakeLock!.requests);
const dropLocks = (page: Page) => page.evaluate(() => (window as unknown as Stubbed).__wakeLock!.drop());
const allowLocks = (page: Page) => page.evaluate(() => void ((window as unknown as Stubbed).__wakeLock!.refusing = false));

async function setVisibility(page: Page, state: DocumentVisibilityState) {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
    if (state === 'hidden') (window as unknown as Stubbed).__wakeLock?.drop();
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }, state);
}

const unexpectedToasts = (page: Page) => toasts(page).locator('.toast').filter({ hasNotText: 'ready to work offline' });

test('AC1 holds one screen wake lock on every screen, taken without a tap', async ({ page }) => {
  await stubWakeLock(page);
  await openApp(page);
  await expect.poll(() => liveLocks(page)).toBe(1);
  expect(await requests(page)).toEqual(['screen']);

  for (const screen of ['Library', 'Free play', 'Practice', 'Today']) {
    await nav(page, screen).tap();
    await expect(nav(page, screen)).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => liveLocks(page)).toBe(1);
  }
});

test('AC2 takes the wake lock again each time the app comes back to the front', async ({ page }) => {
  await stubWakeLock(page);
  await openApp(page);
  await expect.poll(() => liveLocks(page)).toBe(1);

  for (let round = 0; round < 2; round++) {
    await setVisibility(page, 'hidden');
    expect(await liveLocks(page)).toBe(0);
    await setVisibility(page, 'visible');
    await expect.poll(() => liveLocks(page)).toBe(1);
  }
});

test('AC3 keeps working when the wake lock is refused or dropped, and asks again on the next tap', async ({ page }) => {
  const errors = collectErrors(page);
  await stubWakeLock(page, { refusing: true });
  await openApp(page);
  await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(0);

  const refused = (await requests(page)).length;
  await nav(page, 'Library').tap();
  await expect(nav(page, 'Library')).toHaveAttribute('aria-current', 'page');
  await expect.poll(async () => (await requests(page)).length).toBeGreaterThan(refused);
  expect(await liveLocks(page)).toBe(0);

  await allowLocks(page);
  await nav(page, 'Today').tap();
  await expect.poll(() => liveLocks(page)).toBe(1);

  await dropLocks(page);
  expect(await liveLocks(page)).toBe(0);
  await nav(page, 'Today').tap();
  await expect.poll(() => liveLocks(page)).toBe(1);

  await expect(unexpectedToasts(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('AC4 starts and works with no console error when wake lock is not supported', async ({ page }) => {
  const errors = collectErrors(page);
  await removeWakeLock(page);
  await openApp(page);
  expect(await page.evaluate(() => 'wakeLock' in navigator)).toBe(false);

  await nav(page, 'Library').tap();
  await openLevels(page);
  await expect(page.locator('.card').first()).toBeVisible();
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await nav(page, 'Free play').tap();
  await expect(page.locator('[data-midi="60"]')).toBeVisible();

  await expect(unexpectedToasts(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe(() => {
  test.use({ viewport: { width: 1440, height: 800 }, userAgent: devices['Desktop Chrome'].userAgent, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });

  test('AC1 asks for no wake lock without a touch screen', async ({ page }) => {
    await stubWakeLock(page);
    await openApp(page);
    await nav(page, 'Library').click();
    await expect(nav(page, 'Library')).toHaveAttribute('aria-current', 'page');
    expect(await requests(page)).toEqual([]);
  });
});
