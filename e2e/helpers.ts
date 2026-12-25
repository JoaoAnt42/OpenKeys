import { expect, type Page } from '@playwright/test';

export type OK = {
  runtime: { bus: { push: (e: object) => void }; engine: { now: () => number; player: { timeline: { timeAt: (b: number) => number } } } };
  useApp: { getState: () => { settingsLoaded: boolean; updateSettings: (p: object) => void; score: { tempoMap: { bpm: number }[]; notes: { midi: number; startBeat: number; hand: string }[] } } };
};

export async function openApp(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().settingsLoaded);
  await page.evaluate(() => (globalThis as unknown as { __openkeys: OK }).__openkeys.useApp.getState().updateSettings({ inputSource: 'virtual', countInBars: 0, metronome: false }));
}

export async function openSong(page: Page, title: string, variant: string) {
  await openApp(page);
  await page.getByRole('button', { name: /Library/ }).first().click();
  const card = page.locator('.card', { hasText: title });
  await card.getByRole('button', { name: variant }).click();
  await expect(page.getByRole('button', { name: /Start/ })).toBeVisible();
}

export const openOdeRH = (page: Page) => openSong(page, 'Ode to Joy', 'Right hand');

export const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Practice controls' });

export async function playMoments(page: Page, moments: number[][], holdMs = 0) {
  for (const midis of moments) {
    await page.evaluate(
      async ({ midis, holdMs }) => {
        const { runtime } = (globalThis as unknown as { __openkeys: OK }).__openkeys;
        const send = (kind: string, velocity: number) => {
          for (const midi of midis) runtime.bus.push({ kind, midi, time: runtime.engine.now(), velocity, confidence: 1, source: 'virtual' });
        };
        send('noteOn', 0.6);
        if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
        send('noteOff', 0);
      },
      { midis, holdMs },
    );
  }
}

export const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name });

export async function openLibrary(page: Page) {
  await openApp(page);
  await nav(page, 'Library').click();
}
