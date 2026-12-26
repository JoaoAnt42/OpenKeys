import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { OpenKeysDB, kvGet, kvSet, setDb } from '../src/core/progress/db';
import { useApp } from '../src/ui/store';

it('a setting changed while the stored settings are being read keeps them all, on disk and in memory', async () => {
  setDb(new OpenKeysDB('test-' + Math.random()));
  const stored = { theme: 'dark', countInBars: 2, metronome: false, onboarded: true };
  await kvSet('settings', stored);

  const loading = useApp.getState().loadSettings();
  useApp.getState().updateSettings({ sidebarOpen: false });
  await loading;

  const kept = { ...stored, sidebarOpen: false };
  expect.soft(useApp.getState().settings).toMatchObject(kept);
  await expect.poll(() => kvGet('settings')).toMatchObject(kept);
});
