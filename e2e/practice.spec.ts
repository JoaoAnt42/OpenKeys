import { test, expect } from '@playwright/test';
import { goTo, openApp, openOdeRH, openVersion, toolbarButton, type OK } from './helpers';

test('wait mode: right notes advance, a wrong note is graded and coached', async ({ page }) => {
  await openOdeRH(page);
  await page.getByRole('button', { name: 'Wait', exact: true }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  // Ode to Joy RH: E E F G | G F E D | C C D E | E D D  (computer keys: D=E4, F=F4, G=G4, S=D4, A=C4)
  const seq = ['KeyD', 'KeyD', 'KeyF', 'KeyG', 'KeyG', 'KeyF', 'KeyD', 'KeyS', 'KeyA', 'KeyA', 'KeyS', 'KeyD', 'KeyD', 'KeyS', 'KeyS'];
  for (const [i, k] of seq.entries()) {
    if (i === 2) {
      // deliberate mistake: G instead of F
      await page.keyboard.down('KeyG');
      await page.keyboard.up('KeyG');
      await expect(page.locator('.feedback-line')).toContainText('try F4');
    }
    await page.keyboard.down(k);
    await page.waitForTimeout(620);
    await page.keyboard.up(k);
    await page.waitForTimeout(40);
  }
  await page.getByRole('button', { name: /Stop/ }).click();
  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results).toBeVisible();
  // 15 notes reached, 1 wrong first try -> 93%
  await expect(results).toContainText('93%');
  await expect(results).toContainText('Wrong note 1');
});

test('play-along: timing, a wrong note and a missed note are graded', async ({ page }) => {
  await openOdeRH(page);
  await page.getByRole('button', { name: 'Play along', exact: true }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  // Inject key presses at the exact scheduled times (on the audio clock), with mistakes.
  await page.evaluate(async () => {
    const ok = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const notes = ok.useApp.getState().score.notes.slice(0, 16);
    const eng = ok.runtime.engine;
    await new Promise((r) => setTimeout(r, 300));
    for (const [i, n] of notes.entries()) {
      if (i === 5) continue; // missed
      const t = eng.player.timeline.timeAt(n.startBeat);
      const midi = i === 9 ? n.midi + 2 : n.midi; // wrong pitch
      const wait = (t - eng.now()) * 1000;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      ok.runtime.bus.push({ kind: 'noteOn', midi, time: t + (i === 3 ? 0.07 : 0), velocity: 0.6, confidence: 1, source: 'virtual' });
      ok.runtime.bus.push({ kind: 'noteOff', midi, time: t + 0.3, velocity: 0, confidence: 1, source: 'virtual' });
    }
  });
  await page.getByRole('button', { name: /Stop/ }).click();
  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results).toBeVisible();
  await expect(results).toContainText('Missed 1');
  await expect(results).toContainText('Wrong note 1');
  await expect(results).toContainText('Trouble spots');
  await results.getByRole('button', { name: /^Practise this at \d+%$/ }).first().click();
  await expect(results).toBeHidden();
  await expect(toolbarButton(page, 'Loop drill')).toHaveAttribute('aria-pressed', 'true');
});

test('the sidebar stays away while a piece is open, the top edge brings nothing, and Menu opens it', async ({ page }) => {
  await openOdeRH(page);
  const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
  const screens = page.getByRole('navigation', { name: 'Main' });
  const menu = toolbarButton(page, 'Menu');
  await expect(menu).toBeVisible({ timeout: 3000 });
  await expect(sidebar).toBeHidden();
  await page.mouse.move(400, 400);
  await page.mouse.move(400, 1, { steps: 4 });
  await page.waitForTimeout(300);
  await expect(screens).toBeHidden({ timeout: 3000 });
  await expect(sidebar).toBeHidden();
  // Every practice control fits on one line at desktop width.
  const tb = await page.locator('.toolbar').evaluate((e) => ({ h: (e as HTMLElement).offsetHeight, over: e.scrollWidth - e.clientWidth }));
  expect(tb.h).toBeLessThan(56);
  expect(tb.over).toBe(0);
  await menu.click();
  await expect(sidebar).toBeVisible({ timeout: 3000 });
  await expect(screens).toBeVisible({ timeout: 3000 });
});

test('the sheet fits the screen width and keys stay lit while held', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openApp(page);
  await openVersion(page, 'builtin-ode-R');
  const sheet = page.locator('.sheet-wrap');
  await expect(sheet.locator('.osmd-host svg')).toBeVisible();
  // No sideways scroll and no scrollbar taking width, also after a small resize.
  const fits = () => sheet.evaluate((e) => ({ over: e.scrollWidth - e.clientWidth, bar: (e as HTMLElement).offsetWidth - e.clientWidth }));
  expect(await fits()).toEqual({ over: 0, bar: 0 });
  await page.setViewportSize({ width: 884, height: 700 });
  await expect.poll(async () => (await fits()).over).toBe(0);

  const e4 = page.getByRole('group', { name: /Piano keyboard/ }).getByLabel('E4', { exact: true });
  await page.keyboard.down('KeyD');
  await expect(e4).toHaveClass(/\bdown\b/);
  await page.keyboard.up('KeyD');
  await expect(e4).not.toHaveClass(/\bdown\b/);
  // In a take the held right note turns green and stays lit until released.
  await page.getByRole('button', { name: 'Wait', exact: true }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  await page.keyboard.down('KeyD');
  await expect(e4).toHaveClass(/\bhit\b/);
  await page.waitForTimeout(500);
  await expect(e4).toHaveClass(/\bhit\b/);
  await page.keyboard.up('KeyD');
  await expect(e4).not.toHaveClass(/\bhit\b/);
});

test('the sheet still renders when the saved mastery cannot be read', async ({ page }) => {
  await page.addInitScript(() => {
    for (const source of [IDBIndex.prototype, IDBObjectStore.prototype] as unknown as Record<string, (...args: unknown[]) => unknown>[]) {
      for (const method of ['getAll', 'getAllKeys', 'openCursor', 'openKeyCursor', 'count']) {
        const read = source[method];
        source[method] = function (this: IDBIndex | IDBObjectStore, ...args: unknown[]) {
          const store = 'objectStore' in this ? this.objectStore : this;
          if (store.name !== 'measureStats') return read.apply(this, args);
          Object.assign(window, { masteryReadFailed: true });
          throw new DOMException('Mastery cannot be read', 'UnknownError');
        };
      }
    }
  });
  await openOdeRH(page);
  await expect(page.locator('.sheet-wrap .osmd-host g.staffline').first()).toBeAttached({ timeout: 15_000 });
  expect(await page.evaluate(() => 'masteryReadFailed' in window)).toBe(true);
});
