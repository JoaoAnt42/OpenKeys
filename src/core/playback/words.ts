import type { Score, ScoreNote } from '../types';
import { tiedLengthBeats } from '../score/events';
import { TempoMap } from '../score/tempo';

export interface Phrase {
  text: string;
  startBeat: number;
  endBeat: number;
}

const MIN_PHRASE_SEC = 1.5;
const MAX_PHRASE_SEC = 6;
const REST_BEATS = 1;
const SPOKEN_CHARS_PER_SEC = 14;
const PUNCTUATED = /[,.!?;:][)\]}"'”’»]*$/;
const REAL_HYPHEN = /\p{L}-$/u;

/** The notes of the hand that sings in each bar: the left one only where it sings and the right one doesn't. */
function sungLine(notes: readonly ScoreNote[]): ScoreNote[] {
  const barsSungBy = (left: boolean) => new Set(notes.filter((n) => n.lyric && (n.hand === 'L') === left).map((n) => n.measure));
  const right = barsSungBy(false);
  const left = barsSungBy(true);
  return notes
    .filter((n) => (n.hand === 'L') === (!right.has(n.measure) && (right.size === 0 || left.has(n.measure))))
    .sort((a, b) => a.startBeat - b.startBeat);
}

export function phrasesOf(score: Score): Phrase[] {
  const tempo = new TempoMap(score.tempoMap);
  const phrases: Phrase[] = [];
  let text = '';
  let startBeat = 0;
  let endBeat = 0;
  let sungBeat = -1;
  let reach = 0;
  let rested = false;
  let wordEnded = true;
  const close = () => {
    if (text) phrases.push({ text: text.trim(), startBeat, endBeat });
    text = '';
  };
  for (const n of sungLine(score.notes)) {
    rested ||= n.startBeat - reach >= REST_BEATS - 1e-6;
    reach = Math.max(reach, n.startBeat + n.durationBeats);
    if (!n.lyric || n.tiedFromPrevious || n.startBeat === sungBeat) continue;
    if (wordEnded) {
      const sec = tempo.durationSec(startBeat, endBeat - startBeat);
      if (rested || sec >= MAX_PHRASE_SEC || (sec >= MIN_PHRASE_SEC && PUNCTUATED.test(text.trim()))) close();
    }
    if (!text) startBeat = n.startBeat;
    const { syllabic } = n.lyric;
    wordEnded = (syllabic === 'single' || syllabic === 'end') && !REAL_HYPHEN.test(n.lyric.text);
    text += wordEnded ? `${n.lyric.text} ` : n.lyric.text;
    sungBeat = n.startBeat;
    endBeat = n.startBeat + tiedLengthBeats(score.notes, n);
    rested = false;
  }
  close();
  return phrases;
}

export function speechRate(text: string, seconds: number): number {
  return Math.min(2, Math.max(0.5, text.length / SPOKEN_CHARS_PER_SEC / seconds));
}
