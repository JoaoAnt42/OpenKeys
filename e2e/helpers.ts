import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { SR, synthPiano } from '../tests/audio/synth';
import type { Score } from '../src/core/types';
import { writeWav } from '../tests/audio/wav';

export type OK = {
  openById: (id: string) => Promise<void>;
  runtime: {
    bus: { push: (e: object) => void; events: { on: (listen: (e: { kind: string }) => void) => void } };
    engine: { now: () => number; player: { playing: boolean; timeline: { timeAt: (b: number) => number } } };
  };
  useApp: {
    getState: () => {
      settingsLoaded: boolean;
      updateSettings: (p: object) => void;
      set: (patch: object) => void;
      go: (screen: string) => void;
      toast: (text: string) => void;
      lessonId: string | null;
      score: { tempoMap: { bpm: number }[]; notes: { midi: number; startBeat: number; hand: string }[] };
    };
  };
};

export const setSettings = (page: Page, patch: object) =>
  page.evaluate((p) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings(p), patch);

export const goTo = (page: Page, screen: string) =>
  page.evaluate((s) => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().go(s), screen);

export const stubSilentMic = (page: Page) =>
  page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });

/** Mocked Web MIDI: one keyboard with an input and an output that records what it is sent. */
export const mockMidiKeyboard = () => {
  const input = { id: 'in1', name: 'CASIO USB-MIDI', manufacturer: 'Casio', state: 'connected', type: 'input', onmidimessage: null };
  const sent: number[][] = [];
  const output = { id: 'out1', name: 'CASIO USB-MIDI', manufacturer: 'Casio', state: 'connected', type: 'output', send: (b: number[]) => sent.push([...b]) };
  const access = { inputs: new Map([[input.id, input]]), outputs: new Map([[output.id, output]]), onstatechange: null, sysexEnabled: false };
  (navigator as unknown as { requestMIDIAccess: () => Promise<unknown> }).requestMIDIAccess = async () => access;
  (window as unknown as { __midiSent: number[][] }).__midiSent = sent;
};

export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|samples/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

export async function openApp(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await setSettings(page, { inputSource: 'virtual', countInBars: 0, metronome: false });
}

export const put = (page: Page, store: string, rows: object[]) =>
  page.evaluate(
    async ({ store, rows }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('openkeys');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction(store, 'readwrite');
      for (const row of rows) tx.objectStore(store).put(row);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { store, rows },
  );

export async function openVersion(page: Page, scoreId: string) {
  await goTo(page, 'today');
  await expect(page.getByRole('button', { name: 'Open course' })).toBeVisible();
  await page.evaluate((id) => (globalThis as unknown as { __openkeys: OK }).__openkeys.openById(id), scoreId);
  await expect(page.getByRole('button', { name: /Start/ })).toBeVisible();
}

export async function openSong(page: Page, scoreId: string) {
  await openApp(page);
  await openVersion(page, scoreId);
}

export const openOdeRH = (page: Page) => openSong(page, 'builtin-ode-R');

export const pieceName = (page: Page) => page.locator('.piece-name');

export async function openedScore(page: Page) {
  await expect(toolbar(page)).toBeVisible();
  return page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().score as unknown as Score);
}

export const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Practice controls' });
export const toolbarButton = (page: Page, name: string) => toolbar(page).getByRole('button', { name, exact: true });
export const toolbarSelect = (page: Page, name: string) => toolbar(page).getByRole('combobox', { name, exact: true });

export const toolbarFaults = (page: Page, { oneLine = true } = {}) =>
  toolbar(page).evaluate((bar, oneLine) => {
    const controls = [...bar.querySelectorAll<HTMLElement>('button, select, input')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 1);
    const centre = (r: DOMRect) => r.top + r.height / 2;
    const line = centre(controls[0].getBoundingClientRect());
    const faults = controls.flatMap((el) => {
      const name = el.getAttribute('aria-label') ?? el.textContent!.trim();
      const r = el.getBoundingClientRect();
      const parent = el.parentElement!.getBoundingClientRect();
      return [
        oneLine && Math.abs(centre(r) - line) > 2 && `${name}: off the line`,
        (r.left < -0.5 || r.right > window.innerWidth + 0.5) && `${name}: past the screen edge`,
        (r.left < parent.left - 0.5 || r.right > parent.right + 0.5 || r.top < parent.top - 0.5 || r.bottom > parent.bottom + 0.5) && `${name}: clipped by its parent`,
        el.tagName === 'BUTTON' && el.scrollWidth - el.clientWidth > 1 && `${name}: label cut`,
      ].filter(Boolean);
    });
    return bar.scrollWidth > bar.clientWidth ? [...faults, 'the toolbar scrolls sideways'] : faults;
  }, oneLine);

export async function listenForNotes(page: Page) {
  await page.evaluate(() => {
    const state = window as unknown as { heard: number };
    state.heard = 0;
    (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.bus.events.on((e) => {
      if (e.kind === 'noteOn') state.heard++;
    });
  });
}

export const playing = (page: Page) => page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.runtime.engine?.player.playing ?? false);

export const notesHeard = (page: Page) => page.evaluate(() => (window as unknown as { heard: number }).heard);

export const takeResults = (page: Page) => page.getByRole('dialog', { name: 'Take results' });

export const momentsOf = (page: Page, hands: string[] = ['L', 'R']) =>
  page.evaluate((hands) => {
    const { score } = (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState();
    const notes = score.notes.filter((n) => hands.includes(n.hand));
    const beats = [...new Set(notes.map((n) => n.startBeat))].sort((a, b) => a - b);
    return beats.map((beat) => notes.filter((n) => n.startBeat === beat).map((n) => n.midi));
  }, hands);

export async function playMoments(page: Page, moments: number[][], holdMs = 0) {
  for (const midis of moments) {
    await page.evaluate(
      async ({ midis, holdMs }) => {
        const heldSec = 4;
        const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
        const pressed = runtime.engine.now();
        const send = (kind: string, velocity: number, time: number) => {
          for (const midi of midis) runtime.bus.push({ kind, midi, time, velocity, confidence: 1, source: 'virtual' });
        };
        send('noteOn', 0.6, pressed);
        if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
        send('noteOff', 0, pressed + heldSec);
      },
      { midis, holdMs },
    );
  }
}

export const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Sidebar' });
export const addMusic = (page: Page) => sidebar(page).getByRole('button', { name: 'Add music' });
export const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name });

export async function openLibrary(page: Page) {
  await openApp(page);
  await nav(page, 'Library').click();
}

export async function openMore(page: Page) {
  const more = nav(page, 'More');
  await expect(more).toBeVisible();
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
}

export const levelRows = (page: Page) => page.getByRole('main').getByRole('button', { name: /^Level \d+\b/ });

export async function openLevels(page: Page) {
  const levels = levelRows(page);
  await expect(levels.first()).toBeVisible();
  for (const level of await levels.all()) {
    if (!(await level.isEnabled())) continue;
    if ((await level.getAttribute('aria-expanded')) !== 'true') await level.click();
    await expect(level).toHaveAttribute('aria-expanded', 'true');
  }
}

export const levelSongs = (page: Page, level: number) => page.getByRole('main').getByRole('group', { name: `Level ${level}`, exact: true });

export const card = (page: Page, title: string) => page.getByRole('main').locator('.card', { has: page.getByRole('heading', { name: title, exact: true }) });

export const session = (patch: object) => ({
  scoreId: 'builtin-ode-R',
  scoreTitle: 'Ode to Joy',
  startedAt: Date.now(),
  durationSec: 30,
  mode: 'playalong',
  hands: 'R',
  tempoFactor: 1,
  source: 'virtual',
  accuracy: 0.9,
  timing: 0.8,
  dynamics: null,
  notesPlayed: 30,
  ...patch,
});

export const MODEL = '**/models/**';
export const SLOW = 40_000;
export const BUILT_IN_COUNT = 53;
export const ABC = 'X:1\nT:Little tune\nM:4/4\nL:1/4\nK:C\nC D E F | G A B c |\n';

export function wavFile(name: string, samples: Float32Array, sampleRate = SR): string {
  const path = test.info().outputPath(name);
  writeWav(path, samples, sampleRate);
  return path;
}

export function clip(): string {
  const notes = [60, 62, 64, 65, 67, 69, 71, 72, 67].map((midi, i) => ({ midi, start: 0.2 + i * 0.5, dur: 0.45 }));
  return wavFile('clip.wav', synthPiano(notes, 5));
}

export function file(name: string, data: string | Uint8Array): string {
  const path = test.info().outputPath(name);
  writeFileSync(path, data);
  return path;
}

export const working = (page: Page) => page.getByRole('dialog', { name: 'Working out the notes' });
export const summary = (page: Page) => page.getByRole('dialog', { name: 'Import summary' });
export const toasts = (page: Page) => page.locator('.toasts');

export async function drop(page: Page, ...files: { path: string; type: string }[]) {
  const dataTransfer = await page.evaluateHandle(
    (files) => {
      const dt = new DataTransfer();
      for (const { name, type, base64 } of files) dt.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type }));
      return dt;
    },
    files.map(({ path, type }) => ({ name: path.split(/[\\/]/).pop()!, type, base64: readFileSync(path).toString('base64') })),
  );
  await page.dispatchEvent('body', 'drop', { dataTransfer });
}

export function gate() {
  let release = () => {};
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

export async function holdModel(page: Page) {
  const { opened, release } = gate();
  await page.route(MODEL, async (route) => {
    await opened;
    await route.continue().catch(() => {});
  });
  return release;
}

export async function expectNothingSaved(page: Page) {
  await nav(page, 'Today').click();
  await nav(page, 'Library').click();
  await page.getByRole('button', { name: 'My imports' }).click();
  await page.waitForTimeout(500);
  await expect(page.locator('.card')).toHaveCount(0);
}
