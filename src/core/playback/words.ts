import type { Score, ScoreNote } from '../types';
import { tiedLengthBeats } from '../score/events';
import { hasRealHyphen } from '../score/lyrics';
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

function sungLine(notes: readonly ScoreNote[]): ScoreNote[] {
  const sung = notes.filter((n) => n.lyric);
  const rightBeats = new Set(sung.filter((n) => n.hand !== 'L').map((n) => n.startBeat));
  const rightBars = new Set(sung.filter((n) => n.hand !== 'L').map((n) => n.measure));
  const leftBars = new Set(sung.filter((n) => n.hand === 'L' && !rightBeats.has(n.startBeat)).map((n) => n.measure));
  return notes
    .filter((n) => (n.hand === 'L' ? rightBars.size === 0 || leftBars.has(n.measure) : rightBars.size > 0 && (rightBars.has(n.measure) || !leftBars.has(n.measure))))
    .sort((a, b) => a.startBeat - b.startBeat || Number(a.hand === 'L') - Number(b.hand === 'L'));
}

interface Syllable {
  note: ScoreNote;
  text: string;
  syllabic: NonNullable<ScoreNote['lyric']>['syllabic'];
  afterRest: boolean;
}

function syllablesOf(notes: readonly ScoreNote[]): Syllable[] {
  const syllables: Syllable[] = [];
  let sungBeat = -1;
  let reach = 0;
  let afterRest = false;
  for (const note of sungLine(notes)) {
    afterRest ||= note.startBeat - reach >= REST_BEATS - 1e-6;
    reach = Math.max(reach, note.startBeat + note.durationBeats);
    if (!note.lyric || note.tiedFromPrevious || note.startBeat === sungBeat) continue;
    syllables.push({ note, ...note.lyric, afterRest });
    sungBeat = note.startBeat;
    afterRest = false;
  }
  return syllables;
}

function wordsOf(syllables: readonly Syllable[]) {
  const words = syllables.map((s) => ({ ...s, endsWord: false, unterminated: false }));
  let unterminated = false;
  for (let i = words.length - 1; i >= 0; i--) {
    const { text, syllabic } = words[i];
    const next = words[i + 1]?.syllabic;
    const hyphen = hasRealHyphen(text);
    const closed = !hyphen && (syllabic === 'single' || syllabic === 'end');
    const dropped = !closed && (!next || (!hyphen && (next === 'begin' || next === 'single')));
    if (closed || dropped) unterminated = dropped;
    words[i].endsWord = closed || dropped;
    words[i].unterminated = unterminated;
  }
  return words;
}

export function phrasesOf(score: Score): Phrase[] {
  const tempo = new TempoMap(score.tempoMap);
  const tied = score.notes.filter((n) => n.tiedFromPrevious);
  const phrases: Phrase[] = [];
  let text = '';
  let startBeat = 0;
  let endBeat = 0;
  let wordEnded = true;
  const close = () => {
    if (text) phrases.push({ text: text.trim(), startBeat, endBeat });
    text = '';
  };
  for (const s of wordsOf(syllablesOf(score.notes))) {
    if (wordEnded || s.unterminated) {
      const sec = tempo.durationSec(startBeat, endBeat - startBeat);
      if (s.afterRest || sec >= MAX_PHRASE_SEC || (wordEnded && sec >= MIN_PHRASE_SEC && PUNCTUATED.test(text.trim()))) close();
    }
    if (!text) startBeat = s.note.startBeat;
    wordEnded = s.endsWord;
    text += wordEnded ? `${s.text} ` : s.text;
    endBeat = s.note.startBeat + tiedLengthBeats(tied, s.note);
  }
  close();
  return phrases;
}

export function speechRate(text: string, seconds: number): number {
  return Math.min(2, Math.max(0.5, text.length / SPOKEN_CHARS_PER_SEC / seconds));
}
