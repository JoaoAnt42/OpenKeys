import { importAudio } from '../audioImport';
import { refuseWhileBusy } from '../importer';
import { useApp } from '../store';

const FAILED = 'Could not download the audio. Nothing was saved.';

async function audioOrReason(id: string, signal: AbortSignal): Promise<File | string> {
  try {
    const response = await fetch('/__link-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
      signal,
    });
    const name = response.headers.get('X-File-Name');
    if (response.status === 200 && name) return new File([await response.blob()], decodeURIComponent(name));
    const { error } = (await response.json()) as { error?: unknown };
    return !response.ok && typeof error === 'string' ? error : FAILED;
  } catch {
    return FAILED;
  }
}

export async function importLink(id: string): Promise<void> {
  if (refuseWhileBusy(true)) return;
  const { set, toast } = useApp.getState();
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => {
    controller.abort();
    set({ transcribing: null });
  };
  set({ transcribing: { name: 'the YouTube audio', progress: null, cancel } });
  const audio = await audioOrReason(id, signal);
  if (signal.aborted) return;
  if (typeof audio === 'string') {
    set({ transcribing: null });
    toast(audio, 'bad');
    return;
  }
  await importAudio(audio);
}
