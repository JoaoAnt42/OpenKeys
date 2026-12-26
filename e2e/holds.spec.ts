import { test, expect, type Page } from '@playwright/test';
import { openSong, playMoments, toolbar, type OK } from './helpers';

const soon = { timeout: 3000 };

type Recorded = { fallingText: Map<string, number> };

const recordFallingText = (page: Page) =>
  page.addInitScript(() => {
    const written = new Map<string, number>();
    Object.assign(window, { fallingText: written });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.getAttribute('aria-label') === 'Falling notes') {
        const depth = this.getTransform().f / this.canvas.height;
        written.set(args[0], Math.min(depth, written.get(args[0]) ?? depth));
      }
      fillText.apply(this, args);
    };
  });

const fallingText = (page: Page) => page.evaluate(() => [...(window as unknown as Recorded).fallingText.keys()]);

const redrawFallingText = async (page: Page) => {
  await page.evaluate(() => (window as unknown as Recorded).fallingText.clear());
  await page.waitForTimeout(300);
};

test('play-along: notes let go early or held too long show on the sheet, the falling notes and the results', async ({ page }) => {
  await recordFallingText(page);
  await openSong(page, 'Twinkle, Twinkle, Little Star', 'Right hand');
  await expect(page.locator('.sheet-wrap .osmd-host svg')).toBeVisible();
  await page.getByRole('button', { name: 'Play along', exact: true }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  await expect(page.getByRole('button', { name: /Stop/ })).toBeVisible();

  const beforeAnyBadHold = await page.evaluate(async () => {
    const ok = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const notes = ok.useApp.getState().score.notes.slice(0, 7);
    const eng = ok.runtime.engine;
    await new Promise((r) => setTimeout(r, 300));
    const releaseBeats = [0.9, 3.8, 2.9, 3.9, 4.9, 5.9, 6.3];
    const events = notes
      .flatMap((n, i) => [
        { kind: 'noteOn', midi: n.midi, beat: n.startBeat, velocity: 0.6 },
        { kind: 'noteOff', midi: n.midi, beat: releaseBeats[i], velocity: 0 },
      ])
      .sort((a, b) => a.beat - b.beat);
    let early: string[] = [];
    for (const { beat, ...e } of events) {
      const time = eng.player.timeline.timeAt(beat);
      const wait = (time - eng.now()) * 1000;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (beat === 1) early = [...(window as unknown as Recorded).fallingText.keys()];
      ok.runtime.bus.push({ ...e, time, confidence: 1, source: 'virtual' });
    }
    await new Promise((r) => setTimeout(r, 300));
    return early;
  });
  expect(beforeAnyBadHold).not.toContain('Short');
  expect(beforeAnyBadHold).not.toContain('Long');

  await expect.soft(page.locator('text[data-hold="short"]')).toHaveText('Short', soon);
  await expect.soft(page.locator('text[data-hold="long"]')).toHaveText('Long', soon);
  await expect.soft(page.locator('text[data-hold]')).toHaveCount(2, soon);
  await expect.configure({ soft: true }).poll(() => fallingText(page), soon).toEqual(expect.arrayContaining(['Short', 'Long']));
  await redrawFallingText(page);
  const afterTheKeyCameUp = await fallingText(page);
  expect.soft(afterTheKeyCameUp).not.toContain('Long');
  expect.soft(afterTheKeyCameUp.length).toBeGreaterThan(0);

  await page.getByRole('button', { name: /Stop/ }).click();
  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results).toBeVisible(soon);
  await expect.soft(results.getByText('Held', { exact: true }).locator('..')).toContainText('71%', soon);
  await expect.soft(results).toContainText('Let go early 1', soon);
  await expect.soft(results).toContainText('Held too long 1', soon);
});

test('results of a take with no long note show no hold figure or pills', async ({ page }) => {
  await openSong(page, 'Prelude in C, BWV 846 (opening)', 'Right hand');
  await page.getByRole('button', { name: /Start/ }).click();
  await expect(page.getByRole('button', { name: /Stop/ })).toBeVisible();
  await playMoments(page, [[67], [72], [76]]);
  await page.getByRole('button', { name: /Stop/ }).click();

  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results).toContainText('Perfect 3', soon);
  await expect(results.getByText('Held', { exact: true })).toHaveCount(0);
  await expect(results).not.toContainText('Let go early');
  await expect(results).not.toContainText('Held too long');
});

test('wait: a note replayed after being let go early loses its "Short"', async ({ page }) => {
  await openSong(page, 'Twinkle, Twinkle, Little Star', 'Right hand');
  await expect(page.locator('.sheet-wrap .osmd-host svg')).toBeVisible();
  await page.getByRole('button', { name: /Start/ }).click();
  await expect(page.getByRole('button', { name: /Stop/ })).toBeVisible();
  const send = (kind: 'noteOn' | 'noteOff') =>
    page.evaluate((kind) => {
      const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
      runtime.bus.push({ kind, midi: 60, time: runtime.engine.now(), velocity: kind === 'noteOn' ? 0.6 : 0, confidence: 1, source: 'virtual' });
    }, kind);

  await send('noteOn');
  await send('noteOff');
  await expect(page.locator('text[data-hold="short"]')).toHaveText('Short', soon);
  await send('noteOn');
  await expect(page.locator('text[data-hold]')).toHaveCount(0, soon);
});

test('loop drill: a key held into the next pass is marked only at the bottom of its lane', async ({ page }) => {
  await recordFallingText(page);
  await openSong(page, 'Twinkle, Twinkle, Little Star', 'Right hand');
  await expect(page.locator('.sheet-wrap .osmd-host svg')).toBeVisible();
  await page.getByRole('button', { name: 'Loop drill', exact: true }).click();
  await page.keyboard.press('Shift+L');
  await expect(toolbar(page)).toContainText('Loop bars 1–2');
  await page.getByRole('button', { name: /Start/ }).click();
  await expect(page.getByRole('button', { name: /Stop/ })).toBeVisible();

  await page.evaluate(async () => {
    const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
    const start = runtime.engine.player.timeline.timeAt(0);
    const secPerBeat = runtime.engine.player.timeline.timeAt(1) - start;
    const until = (beat: number) => new Promise((r) => setTimeout(r, (start + beat * secPerBeat - runtime.engine.now()) * 1000));
    await until(6);
    runtime.bus.push({ kind: 'noteOn', midi: 67, time: start + 6 * secPerBeat, velocity: 0.6, confidence: 1, source: 'virtual' });
    await until(12);
  });

  expect.soft(await page.locator('text[data-hold]').count()).toBe(0);
  await redrawFallingText(page);
  const highestLong = await page.evaluate(() => (window as unknown as Recorded).fallingText.get('Long'));
  expect(highestLong).toBeGreaterThan(0.75);
});
