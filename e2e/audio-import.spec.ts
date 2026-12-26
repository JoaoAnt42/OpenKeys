import { test, expect, type Page } from '@playwright/test';
import midiPackage from '@tonejs/midi';
import { rng, SR } from '../tests/audio/synth';
import type { Score } from '../src/core/types';
import { ABC, clip, drop, expectNothingSaved, file, holdModel, MODEL, openLibrary, SLOW, summary, toasts, wavFile, working } from './helpers';

type OK = {
  useApp: { getState: () => { settingsLoaded: boolean; screen: string; score: Score | null; updateSettings: (p: object) => void; go: (s: string) => void } };
};

const { Midi } = midiPackage;

test.use({ serviceWorkers: 'block' });

async function pick(page: Page, path: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a file' }).click();
  await (await chooser).setFiles(path);
}

function midiFile(name: string): string {
  const midi = new Midi();
  const track = midi.addTrack();
  [60, 64, 67].forEach((m, i) => track.addNote({ midi: m, time: i * 0.5, duration: 0.5 }));
  return file(name, midi.toArray());
}

test('audio import: shows progress, then the summary, and the saved piece opens in practice', async ({ page }) => {
  test.setTimeout(90_000);
  await openLibrary(page);
  const release = await holdModel(page);
  await pick(page, clip());
  const bar = working(page).getByRole('progressbar');
  await expect(bar).toHaveAttribute('aria-valuenow', /^\d+$/);
  const before = Number(await bar.getAttribute('aria-valuenow'));
  await page.evaluate(() => {
    const g = globalThis as unknown as { progressSeen: number[] };
    g.progressSeen = [];
    new MutationObserver((records) => {
      for (const r of records) g.progressSeen.push(Number((r.target as Element).getAttribute('aria-valuenow')));
    }).observe(document.body, { subtree: true, attributeFilter: ['aria-valuenow'] });
  });
  release();
  await expect(summary(page)).toBeVisible({ timeout: SLOW });
  await expect(working(page)).toBeHidden();
  const seen = await page.evaluate(() => (globalThis as unknown as { progressSeen: number[] }).progressSeen);
  expect(Math.max(before, ...seen)).toBeGreaterThan(before);
  expect(Math.max(before, ...seen)).toBeLessThanOrEqual(100);

  await summary(page).getByRole('button', { name: 'Save and practise' }).click();
  await expect(page.getByRole('button', { name: /Start/ })).toBeVisible();
  const opened = await page.evaluate(() => {
    const s = (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState();
    return { screen: s.screen, title: s.score?.title, notes: s.score?.notes.length ?? 0 };
  });
  expect(opened.screen).toBe('practice');
  expect(opened.title).toContain('clip');
  expect(opened.notes).toBeGreaterThan(0);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().go('library'));
  await expect(page.locator('.card', { hasText: 'clip' }).getByRole('button', { name: 'Practise', exact: true })).toBeVisible();
});

test('audio import: a silent file says no notes were found and saves nothing', async ({ page }) => {
  test.setTimeout(90_000);
  await openLibrary(page);
  await pick(page, wavFile('silent.wav', new Float32Array(3 * SR)));
  await expect(toasts(page)).toContainText('No notes found in "silent.wav". Nothing was saved.', { timeout: SLOW });
  await expect(working(page)).toBeHidden();
  await expect(summary(page)).toHaveCount(0);
  await expectNothingSaved(page);
});

test('audio import: a file that is not audio is refused', async ({ page }) => {
  await openLibrary(page);
  await pick(page, file('notes.txt', 'Buy milk and call the piano tuner on Friday.\n'));
  const toast = toasts(page).locator('.toast', { hasText: 'Unsupported file "notes.txt"' });
  await expect(toast).toContainText('MP3');
  await expect(toast).toContainText('WAV');
  await expect(summary(page)).toHaveCount(0);
});

test('audio import: Cancel stops the work and saves nothing', async ({ page }) => {
  await openLibrary(page);
  const release = await holdModel(page);
  await pick(page, clip());
  await working(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  release();
  await expect(working(page)).toBeHidden();
  await page.waitForTimeout(8000);
  await expect(summary(page)).toHaveCount(0);
  await expectNothingSaved(page);
});

test('audio import: audio the browser cannot read is refused', async ({ page }) => {
  await openLibrary(page);
  const random = rng(11);
  await pick(page, file('song.mp3', Uint8Array.from({ length: 4096 }, () => Math.floor(random() * 256))));
  await expect(toasts(page)).toContainText('Could not read "song.mp3". Try MP3 or WAV.', { timeout: 15_000 });
  await expect(working(page)).toBeHidden();
  await expect(summary(page)).toHaveCount(0);
  await expectNothingSaved(page);
});

test('audio import: a file dropped during the work is refused and the work carries on', async ({ page }) => {
  test.setTimeout(90_000);
  await openLibrary(page);
  const release = await holdModel(page);
  await pick(page, clip());
  await expect(working(page)).toBeVisible();
  await drop(page, { path: file('tune.abc', ABC), type: 'text/vnd.abc' });
  await expect(toasts(page)).toContainText('Still working out the notes in "clip.wav". Wait or cancel first.');
  await expect(working(page)).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  release();
  await expect(summary(page)).toBeVisible({ timeout: SLOW });
  await expect(summary(page).getByRole('heading', { level: 2 })).toContainText('clip');
});

test('audio import: a model that cannot be loaded is reported and nothing is saved', async ({ page }) => {
  await openLibrary(page);
  await page.route(MODEL, (route) => route.abort());
  await pick(page, clip());
  await expect(toasts(page)).toContainText('Could not load the note model. Nothing was saved.', { timeout: 15_000 });
  await expect(working(page)).toBeHidden();
  await expect(summary(page)).toHaveCount(0);
  await expectNothingSaved(page);
});

test('audio import: a recording dropped while a summary is open is refused', async ({ page }) => {
  await openLibrary(page);
  await pick(page, file('tune.abc', ABC));
  const heading = summary(page).getByRole('heading', { level: 2 });
  await expect(heading).toHaveText('Imported: Little tune');
  await drop(page, { path: clip(), type: 'audio/wav' });
  await expect(toasts(page)).toContainText('Save or cancel the open import first.');
  await expect(working(page)).toHaveCount(0);
  await expect(heading).toHaveText('Imported: Little tune');
});

test('audio import: a recording over 15 minutes is refused before it is decoded', async ({ page }) => {
  await page.addInitScript(() => {
    OfflineAudioContext.prototype.decodeAudioData = () => Promise.reject(new Error('decoded'));
  });
  await openLibrary(page);
  await pick(page, wavFile('long.wav', new Float32Array(905 * 8000), 8000));
  await expect(toasts(page)).toContainText('"long.wav" is longer than 15 minutes, the limit for recordings.', { timeout: 30_000 });
  await expect(working(page)).toBeHidden();
  await expect(summary(page)).toHaveCount(0);
  await expectNothingSaved(page);
});

test('audio import: a MIDI file is still imported as a score', async ({ page }) => {
  await openLibrary(page);
  await drop(page, { path: midiFile('piece.mid'), type: 'audio/midi' });
  await expect(summary(page).getByRole('heading', { level: 2 })).toContainText('piece');
});

test('audio import: an unreadable recording does not stop the score dropped with it', async ({ page }) => {
  await openLibrary(page);
  await drop(page, { path: file('broken.mp3', new Uint8Array(4096)), type: 'audio/mpeg' }, { path: midiFile('piece.mid'), type: 'audio/midi' });
  await expect(toasts(page)).toContainText('Could not read "broken.mp3". Try MP3 or WAV.');
  await expect(summary(page).getByRole('heading', { level: 2 })).toContainText('piece');
});
