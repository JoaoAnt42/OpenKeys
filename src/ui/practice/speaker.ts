import { useEffect, useState, useSyncExternalStore } from 'react';
import { hyphenated, languageOf, languageTag } from '../../core/language';
import { speechRate } from '../../core/playback/words';
import type { Score } from '../../core/types';

const VOICE_LIST_WAIT_MS = 1000;

const synth = () => (typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null);

const tag = (lang: string) => (languageTag(lang) ?? hyphenated(lang)).toLowerCase();

export const speechLang = (lang?: string) => languageTag(lang) ?? languageTag(navigator.language) ?? 'en';

export const hasWords = (score: Score) => score.notes.some((n) => n.lyric);

export function voiceFor(lang?: string): SpeechSynthesisVoice | null {
  const wanted = speechLang(lang).toLowerCase();
  const rank = (v: SpeechSynthesisVoice) => (tag(v.lang) === wanted ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
  const voices = synth()?.getVoices() ?? [];
  return voices.filter((v) => languageOf(tag(v.lang)) === languageOf(wanted)).sort((a, b) => rank(b) - rank(a))[0] ?? null;
}

function utter(text: string, voice: SpeechSynthesisVoice): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = hyphenated(voice.lang);
  return u;
}

export const speaker = {
  /** Held because Chrome can garbage-collect an utterance that is still being spoken. */
  utterance: null as SpeechSynthesisUtterance | null,

  /** iOS only speaks later on if the first utterance is spoken inside a tap. */
  prime(lang?: string) {
    const voice = voiceFor(lang);
    if (!voice) return;
    const u = utter(' ', voice);
    u.volume = 0;
    synth()?.speak(u);
  },

  say(text: string, seconds: number, lang?: string) {
    const voice = voiceFor(lang);
    if (!voice) return;
    const u = utter(text, voice);
    u.rate = speechRate(text, seconds);
    this.hush();
    synth()?.speak(u);
    this.utterance = u;
  },

  hush() {
    synth()?.cancel();
  },
};

synth()?.getVoices();
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => speaker.hush());

function onVoices(changed: () => void) {
  const s = synth();
  s?.addEventListener?.('voiceschanged', changed);
  return () => s?.removeEventListener?.('voiceschanged', changed);
}

/** Whether there is a voice for the language; undefined while the voice list may still be loading. */
export function useHasVoice(lang?: string): boolean | undefined {
  const found = useSyncExternalStore(onVoices, () => (voiceFor(lang) ? true : synth()?.getVoices().length ? false : null));
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWaited(true), VOICE_LIST_WAIT_MS);
    return () => window.clearTimeout(id);
  }, []);
  return found ?? (waited || !synth() ? false : undefined);
}
