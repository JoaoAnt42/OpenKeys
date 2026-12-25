import { ModelLoadError, MODEL_RATE, transcribeSong } from '../core/input/mic/transcribe';
import { recordingToScore } from '../core/score/fromRecording';
import { ImportError } from '../core/score/import';
import { useApp } from './store';

const MODEL_URL = `${import.meta.env.BASE_URL}models/basic-pitch/model.json`;
const MAX_SECONDS = 15 * 60;
const EXTENSIONS = ['.mp3', '.wav', '.ogg', '.oga', '.opus', '.flac', '.m4a', '.aac', '.webm'];

export const AUDIO_ACCEPT = ['audio/*', 'video/webm', ...EXTENSIONS].join(',');

export function isAudioFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (/midi?$/.test(name) || /midi?$/.test(file.type)) return false;
  return file.type.startsWith('audio/') || file.type === 'video/webm' || EXTENSIONS.some((e) => name.endsWith(e));
}

async function decode(file: File): Promise<AudioBuffer> {
  try {
    return await new OfflineAudioContext(1, 1, MODEL_RATE).decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new ImportError(`Could not read "${file.name}". Try MP3 or WAV.`);
  }
}

function toMono(audio: AudioBuffer): Float32Array {
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels;
  }
  return mono;
}

export async function importAudio(file: File): Promise<void> {
  const { set, toast, settings } = useApp.getState();
  const { name } = file;
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => {
    controller.abort();
    set({ transcribing: null });
  };
  const show = (progress: number) => {
    if (!signal.aborted) set({ transcribing: { name, progress, cancel } });
  };
  show(0);
  try {
    const audio = await decode(file);
    if (signal.aborted) return;
    if (audio.duration > MAX_SECONDS) throw new ImportError(`"${name}" is longer than 15 minutes, the limit for recordings.`);
    const notes = await transcribeSong(toMono(audio), MODEL_URL, { signal, onProgress: show });
    if (!notes.length) throw new ImportError(`No notes found in "${name}". Nothing was saved.`);
    const score = recordingToScore(notes, { title: name.replace(/\.[^.]+$/, ''), splitPoint: settings.splitPoint });
    set({ pendingImport: score, transcribing: null });
  } catch (e) {
    if (signal.aborted) return;
    set({ transcribing: null });
    if (e instanceof ImportError) toast(e.message, 'bad');
    else if (e instanceof ModelLoadError) toast('Could not load the note model. Nothing was saved.', 'bad');
    else toast(`Could not work out the notes in "${name}". Nothing was saved.`, 'bad');
  }
}
