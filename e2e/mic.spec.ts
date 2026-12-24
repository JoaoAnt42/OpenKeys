import { test, expect, chromium, type Page } from '@playwright/test';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

type Calibration = { noiseFloorDb?: number; sound?: { tuningCents: number; shiftSemitones: number; levelDb: number } };
type OK = {
  runtime: {
    calibration: Calibration;
    allEvents: { on: (cb: (e: { kind: string; midi: number; time: number }) => void) => void };
    mic: { frames: { on: (cb: (f: { time: number; gapTime: number }) => void) => void } } | null;
  };
  useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void } };
};

/** What the free play test notes down in the page: keys heard, when sound was lost, and the latest sound's time (s). */
type Listening = { notes: { midi: number; time: number }[]; gaps: number[]; now: number };

const fixture = (name: string) => join(process.cwd(), 'tests', 'fixtures', 'generated', `${name}.wav`);
const wav = fixture('mic-melody');

/**
 * Opens the app in mic mode with a recording as the microphone: getUserMedia returns a stream that
 * plays the file in a loop from the moment it is asked for. Needs no fake device and no system
 * microphone permission; everything behind the stream is the real app.
 */
async function openWithRecording(page: Page, name: string) {
  test.skip(!existsSync(fixture(name)), 'run `npx vitest run tests/accuracy/fixtures.test.ts` first');
  await page.route('**/__recording.wav', (r) => r.fulfill({ path: fixture(name), contentType: 'audio/wav' }));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const src = ctx.createBufferSource();
      src.buffer = await ctx.decodeAudioData(await (await fetch('/__recording.wav')).arrayBuffer());
      src.loop = true;
      const out = ctx.createMediaStreamDestination();
      src.connect(out);
      src.start();
      return out.stream;
    };
  });
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => {
    const g = globalThis as unknown as { __openkeys: OK; heard: number[] };
    g.heard = [];
    g.__openkeys.runtime.allEvents.on((e) => e.kind === 'noteOn' && g.heard.push(e.midi));
    g.__openkeys.useApp.getState().updateSettings({ inputSource: 'mic', countInBars: 0, metronome: false });
  });
}

const heard = (page: Page) => page.evaluate(() => (globalThis as unknown as { heard: number[] }).heard);

const freePlay = async (page: Page) => {
  await page.getByRole('button', { name: /Free play/ }).click();
  await page.getByRole('button', { name: 'Turn on the microphone' }).click();
};

test('mic mode detects notes from fake audio capture', async () => {
  test.skip(!existsSync(wav), 'run `npx vitest run tests/accuracy/fixtures.test.ts` first');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4173/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: { useApp: { getState: () => { settingsLoaded: boolean } } } }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => {
    const ok = (globalThis as unknown as { __openkeys: { useApp: { getState: () => { updateSettings: (p: object) => void } } } }).__openkeys;
    ok.useApp.getState().updateSettings({ inputSource: 'mic' });
  });
  await page.getByRole('button', { name: /Free play/ }).click();
  await page.getByRole('button', { name: 'Turn on the microphone' }).click();
  const recent = page.getByTestId('recent-notes');
  await expect(recent).toContainText('C4', { timeout: 15000 });
  await expect(recent).toContainText('G4', { timeout: 15000 });
  // After a full loop of the file, the four fast repeated E4s are separate notes.
  await page.waitForTimeout(5000);
  const text = await recent.textContent();
  const notes = (text ?? '').split(/\s+/).filter(Boolean);
  expect(notes).toEqual(expect.arrayContaining(['C4', 'D4', 'E4', 'F4', 'G4']));
  let maxRun = 0;
  let run = 0;
  for (const n of notes) {
    run = n === 'E4' ? run + 1 : 0;
    maxRun = Math.max(maxRun, run);
  }
  expect(maxRun).toBeGreaterThanOrEqual(4);
  expect(errors).toEqual([]);
  await browser.close();
});

test('free play shows exactly the keys that were played', async ({ page }) => {
  await openWithRecording(page, 'mic-melody');
  await freePlay(page);
  // C4 D4 E4 F4 G4, then E4 four times quickly, in a loop. The app may start to listen in the middle, and a busy
  // machine loses sound now and then (tests/mic/gaps.test.ts covers that), so this looks at the first whole pass.
  const wholePass = () =>
    page.evaluate(() => {
      const g = globalThis as unknown as Listening;
      const start = g.notes.find((n) => n.midi === 60 && !g.gaps.some((t) => t > n.time - 3 && t < n.time + 4.2));
      return start && g.now > start.time + 4.3 ? g.notes.filter((n) => n.time >= start.time && n.time < start.time + 4.2).map((n) => n.midi) : null;
    });
  await page.waitForFunction(() => !!(globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.mic);
  await page.evaluate(() => {
    const g = globalThis as unknown as Listening & { __openkeys: OK };
    Object.assign(g, { notes: [], gaps: [], now: 0 });
    g.__openkeys.runtime.allEvents.on((e) => e.kind === 'noteOn' && g.notes.push(e));
    g.__openkeys.runtime.mic!.frames.on((f) => {
      g.now = f.time;
      if (f.gapTime) g.gaps.push(f.gapTime);
    });
  });
  let pass: number[] | null = null;
  for (const end = Date.now() + 45_000; !pass && Date.now() < end; await page.waitForTimeout(250)) pass = await wholePass();
  test.skip(!pass && (await page.evaluate(() => (globalThis as unknown as Listening).gaps.length)) > 0, 'this machine lost sound in every pass');
  expect(pass).toEqual([60, 62, 64, 65, 67, 64, 64, 64, 64]);
  await expect(page.getByTestId('recent-notes')).toContainText('G4');
});

test('typing, knocks, claps and a fan are not notes', async ({ page }) => {
  await openWithRecording(page, 'mic-room');
  await freePlay(page);
  // The level bar moves, so the microphone is on; no note may come out.
  await expect.poll(() => page.locator('.meter .bar > div').first().evaluate((el) => parseFloat((el as HTMLElement).style.width)), { timeout: 15000 }).toBeGreaterThan(30);
  await page.waitForTimeout(12000);
  expect(await heard(page)).toEqual([]);
});

test('the sound check measures and saves the keyboard', async ({ page }) => {
  await openWithRecording(page, 'mic-middle-c');
  await freePlay(page);
  await page.getByRole('button', { name: 'Sound check' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sound check' });
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(dialog).toContainText('Play middle C five times', { timeout: 10000 });
  await expect(dialog).toContainText('Your keyboard is in tune', { timeout: 20000 });
  const cal = await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.calibration);
  expect(cal.sound?.shiftSemitones).toBe(0);
  expect(Math.abs(cal.sound!.tuningCents)).toBeLessThanOrEqual(3);
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog).toBeHidden();
});

test('wait mode follows a song through the microphone', async ({ page }) => {
  await openWithRecording(page, 'mic-ode');
  await page.getByRole('button', { name: /Library/ }).first().click();
  await page.locator('.card', { hasText: 'Ode to Joy' }).getByRole('button', { name: 'Right hand' }).click();
  await page.getByRole('button', { name: 'Wait', exact: true }).click();
  const allow = page.getByRole('button', { name: /microphone/i });
  if (await allow.first().isVisible()) await allow.first().click();
  await page.getByRole('button', { name: /Start/ }).click();
  // The file loops, so the take joins in somewhere; one full pass is enough for the first two lines.
  await page.waitForTimeout(24000);
  await page.getByRole('button', { name: /Stop/ }).click();
  const results = page.getByRole('dialog', { name: 'Take results' });
  await expect(results).toBeVisible();
  const right = Number(((await results.textContent()) ?? '').match(/(\d+)%/)?.[1]);
  expect(right).toBeGreaterThanOrEqual(75);
});

test('the sound check says so when the microphone is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
  });
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'mic' }));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('row', { name: /Sound check/ }).getByRole('button', { name: 'Measure' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(dialog).toContainText('The microphone is blocked');
  await expect(dialog.getByRole('button', { name: 'Start' })).toBeEnabled();
});
