import { test, expect, type Page } from '@playwright/test';
import { openSong, type OK } from './helpers';

const soon = { timeout: 3000 };

const recordFallingText = (page: Page) =>
  page.addInitScript(() => {
    const written = new Set<string>();
    Object.assign(window, { fallingText: written });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.getAttribute('aria-label') === 'Falling notes') written.add(args[0]);
      fillText.apply(this, args);
    };
  });

const fallingText = (page: Page) => page.evaluate(() => [...(window as unknown as { fallingText: Set<string> }).fallingText]);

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
      if (beat === 1) early = [...(window as unknown as { fallingText: Set<string> }).fallingText];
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

  await page.getByRole('button', { name: /Stop/ }).click();
  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results).toBeVisible(soon);
  await expect.soft(results.getByText('Held', { exact: true }).locator('..')).toContainText('71%', soon);
  await expect.soft(results).toContainText('Let go early 1', soon);
  await expect.soft(results).toContainText('Held too long 1', soon);
});
