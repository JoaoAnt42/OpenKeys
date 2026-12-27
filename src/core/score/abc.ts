import abcjs from 'abcjs';
import type { Finger, Hand, Score, ScoreNote, TimeSignature } from '../types';
import { assignHandsBySplit } from './hands';
import { buildMeasures, measureAtBeat } from './tempo';
import { makeId } from './ids';
import { ImportError } from './musicxml';

export interface AbcIssue {
  message: string;
  line?: number;
  column?: number;
}

export interface AbcParseResult {
  score: Score | null;
  issues: AbcIssue[];
  /** startChar of each produced note, so the editor can highlight source while playing. */
  noteChars: Map<string, number>;
}

interface AbcAudioNote {
  cmd: string;
  pitch: number;
  start: number;
  duration: number;
  volume?: number;
  startChar?: number;
}

interface AbcElement {
  el_type: string;
  startChar?: number;
  decoration?: string[];
  lyric?: { syllable: string; divider: string }[];
  /** Set by setUpAudio: where the element starts, one entry per pass when it's repeated. */
  currentTrackWholeNotes?: number | number[];
}

interface AbcStaffLike {
  clef?: { type?: string };
  key?: { accidentals?: { acc: string }[] };
  voices?: AbcElement[][];
}

type RawNote = Omit<ScoreNote, 'id' | 'measure'> & { char?: number; track: number };

interface SungElement {
  char: number;
  track: number;
  beats: number[];
  lyric: NonNullable<ScoreNote['lyric']>;
}

/**
 * Comments out second verses and `s:` symbol lines, keeping every character position. abcjs puts
 * both in the same list as the first verse, with nothing to tell them apart on a given note.
 */
function firstVerseOnly(text: string): string {
  let hasVerse = false;
  let continues = false;
  return text
    .split('\n')
    .map((line) => {
      const verse = line.startsWith('w:');
      if (line.startsWith('s:') || (verse && hasVerse && !continues)) return `%:${line.slice(2)}`;
      if (verse) {
        hasVerse = true;
        continues = /\\\s*(%.*)?$/.test(line);
      } else if (line.trim() && !line.startsWith('%')) hasVerse = false;
      return line;
    })
    .join('\n');
}

function readWords(notes: AbcElement[], track: number): SungElement[] {
  const sung: SungElement[] = [];
  let insideWord = false;
  for (const el of notes) {
    const { syllable, divider } = el.lyric?.[0] ?? {};
    if (!syllable) continue;
    const goesOn = divider === '-';
    const syllabic = insideWord ? (goesOn ? 'middle' : 'end') : goesOn ? 'begin' : 'single';
    insideWord = goesOn;
    const beats = [el.currentTrackWholeNotes ?? []].flat().map((whole) => round(whole * 4));
    sung.push({ char: el.startChar!, track, beats, lyric: { text: syllable.replace(/\u00a0/g, ' '), syllabic } });
  }
  return sung;
}

/** Puts each syllable on the lowest note of its chord, from the top voice singing in each hand and measure. `raw` is in time and pitch order. */
function placeWords(raw: RawNote[], sungByChar: Map<number, SungElement>, measureOf: (n: RawNote) => number) {
  const placed = new Set<string>();
  const unplaced = new Set(sungByChar.values());
  const place = (n: RawNote, sung: SungElement | undefined) => {
    if (!sung || placed.has(`${sung.char}@${n.startBeat}`)) return;
    placed.add(`${sung.char}@${n.startBeat}`);
    unplaced.delete(sung);
    n.lyric = sung.lyric;
  };
  for (const n of raw) if (n.char !== undefined) place(n, sungByChar.get(n.char));

  // abcjs plays a trill or turn as notes that don't say which element they came from.
  const ornaments = new Map([...unplaced].flatMap((sung) => sung.beats.map((beat) => [`${sung.track}@${beat}`, sung] as const)));
  for (const n of raw) if (n.char === undefined) place(n, ornaments.get(`${n.track}@${n.startBeat}`));

  const singer = new Map<string, number>();
  const part = (n: RawNote) => `${n.hand}@${measureOf(n)}`;
  for (const n of raw) if (n.lyric) singer.set(part(n), Math.min(n.track, singer.get(part(n)) ?? n.track));
  for (const n of raw) if (n.lyric && n.track !== singer.get(part(n))) delete n.lyric;
}

/**
 * ABC notation to Score. Uses abcjs for parsing and accidental/key resolution
 * (setUpAudio also unrolls repeats and voltas). `V:` voices map to hands:
 * a voice on a bass-clef staff is the left hand; otherwise the first voice is the right hand.
 * A single voice is split by pitch around `splitPoint`.
 */
export function parseAbcDetailed(text: string, opts: { splitPoint?: number; id?: string } = {}): AbcParseResult {
  const issues: AbcIssue[] = [];
  const noteChars = new Map<string, number>();
  let tunes: ReturnType<typeof abcjs.parseOnly>;
  try {
    tunes = abcjs.parseOnly(firstVerseOnly(text));
  } catch (e) {
    return { score: null, issues: [{ message: `Could not parse ABC: ${(e as Error).message}` }], noteChars };
  }
  const tune = tunes[0];
  if (!tune) return { score: null, issues: [{ message: 'No tune found (an ABC tune starts with "X:").' }], noteChars };
  const warnObjs = (tune as unknown as { warningObjects?: { message: string; line: number; column: number }[] }).warningObjects;
  for (const w of warnObjs ?? []) issues.push({ message: stripHtml(w.message), line: w.line, column: w.column });

  let audio: { tracks: AbcAudioNote[][] };
  try {
    audio = (tune as unknown as { setUpAudio: (o: object) => { tracks: AbcAudioNote[][] } }).setUpAudio({});
  } catch (e) {
    issues.push({ message: `Could not build the note sequence: ${(e as Error).message}` });
    return { score: null, issues, noteChars };
  }

  // Map voices (tracks) to clefs.
  const lines = (tune.lines as unknown as { staff?: AbcStaffLike[] }[]).filter((l) => l.staff);
  const trackClefs: string[] = [];
  const decorationsByChar = new Map<number, string[]>();
  const sungByChar = new Map<number, SungElement>();
  for (const [s, st] of (lines[0]?.staff ?? []).entries())
    for (const v of (st.voices ?? []).keys()) {
      const notes = lines.flatMap((l) => l.staff?.[s]?.voices?.[v] ?? []).filter((el) => el.el_type === 'note' && el.startChar !== undefined);
      for (const el of notes) if (el.decoration) decorationsByChar.set(el.startChar!, el.decoration);
      for (const sung of readWords(notes, trackClefs.length)) sungByChar.set(sung.char, sung);
      trackClefs.push(st.clef?.type ?? 'treble');
    }

  const meter = tune.getMeterFraction?.() ?? { num: 4, den: 4 };
  const ts: TimeSignature = { beat: 0, numerator: meter.num || 4, denominator: meter.den || 4 };
  const beatLenWhole = tune.getBeatLength?.() ?? 0.25;
  const bpm = (tune.getBpm?.() ?? 0) > 0 ? tune.getBpm() * beatLenWhole * 4 : 100;
  const pickupWhole = (tune as unknown as { getPickupLength?: () => number }).getPickupLength?.() ?? 0;
  const pickup = pickupWhole * 4;

  const noteTracks = audio.tracks.map((tr) => tr.filter((x) => x.cmd === 'note'));
  const nonEmpty = noteTracks.map((t, i) => ({ t, i })).filter((x) => x.t.length > 0);
  const raw: RawNote[] = [];
  nonEmpty.forEach(({ t, i }, k) => {
    let hand: Hand = 'unknown';
    if (nonEmpty.length > 1) {
      const clef = trackClefs[i] ?? 'treble';
      hand = clef.startsWith('bass') ? 'L' : k === 0 ? 'R' : nonEmpty.some((o) => (trackClefs[o.i] ?? '').startsWith('bass')) ? 'R' : 'L';
    }
    for (const n of t) {
      const note: RawNote = {
        midi: n.pitch,
        startBeat: round(n.start * 4),
        durationBeats: round(n.duration * 4),
        hand,
        char: n.startChar,
        track: i,
      };
      const deco = n.startChar !== undefined ? decorationsByChar.get(n.startChar) : undefined;
      const f = deco?.map(Number).find((x) => x >= 1 && x <= 5);
      if (f) note.finger = f as Finger;
      const dyn = deco?.find((d) => ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'].includes(d));
      if (dyn) note.dynamic = dyn as ScoreNote['dynamic'];
      raw.push(note);
    }
  });
  if (raw.length === 0) {
    issues.push({ message: 'The tune contains no notes.' });
    return { score: null, issues, noteChars };
  }
  if (nonEmpty.length === 1) {
    // One voice: a bass-clef voice is the left hand; a treble melody that stays above E3 is the
    // right hand; anything else (piano parts written in one voice) is split by pitch.
    const clef = trackClefs[nonEmpty[0].i] ?? 'treble';
    if (clef.startsWith('bass')) for (const n of raw) n.hand = 'L';
    else if (raw.every((n) => n.midi >= 52)) for (const n of raw) n.hand = 'R';
    else assignHandsBySplit(raw, opts.splitPoint ?? 60);
  }

  // Propagate dynamics forward per hand and map to velocity.
  const dynVel: Record<string, number> = { ppp: 0.16, pp: 0.26, p: 0.38, mp: 0.5, mf: 0.62, f: 0.75, ff: 0.87, fff: 0.96 };
  raw.sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);
  const curDyn = new Map<Hand, ScoreNote['dynamic']>();
  if (raw.some((n) => n.dynamic)) {
    for (const n of raw) {
      if (n.dynamic) curDyn.set(n.hand, n.dynamic);
      const d = n.dynamic ?? curDyn.get(n.hand) ?? curDyn.get('unknown');
      if (d) {
        n.dynamic = d;
        n.velocity = dynVel[d];
      }
    }
  }

  const end = Math.max(...raw.map((n) => n.startBeat + n.durationBeats));
  const measureLen = (ts.numerator * 4) / ts.denominator;
  let measures;
  if (pickup > 1e-6 && pickup < measureLen - 1e-6) {
    const rest = buildMeasures([ts], Math.max(0, end - pickup));
    measures = [{ index: 0, startBeat: 0, lengthBeats: pickup, number: 0 }, ...rest.map((m) => ({ ...m, index: m.index + 1, startBeat: m.startBeat + pickup, number: m.index + 1 }))];
  } else measures = buildMeasures([ts], end);

  const scoreLike = { measures };
  const measureOf = (n: RawNote) => measureAtBeat(scoreLike, n.startBeat + 1e-6);
  placeWords(raw, sungByChar, measureOf);
  const notes: ScoreNote[] = raw.map((n, i) => {
    const { char, track: _track, ...rest } = n;
    const id = `n${i}`;
    if (char !== undefined) noteChars.set(id, char);
    return { ...rest, id, measure: measureOf(n) };
  });

  const meta = tune.metaText as { title?: string; composer?: string; rhythm?: string };
  const key = tune.getKeySignature?.() as { root?: string; acc?: string; mode?: string; accidentals?: { acc: string }[] } | undefined;
  const fifths = keyToFifths(key);
  const score: Score = {
    id: opts.id ?? makeId('abc'),
    title: meta?.title || 'Untitled exercise',
    composer: meta?.composer,
    source: 'abc',
    tempoMap: [{ beat: 0, bpm: round(bpm) }],
    timeSignatures: [ts],
    keySignatures: [{ beat: 0, fifths, mode: key?.mode === 'm' ? 'minor' : 'major' }],
    measures,
    notes,
    abc: text,
  };
  return { score, issues, noteChars };
}

export function parseAbc(text: string, opts: { splitPoint?: number; id?: string } = {}): Score {
  const r = parseAbcDetailed(text, opts);
  if (!r.score) throw new ImportError(r.issues.map((i) => i.message).join('\n') || 'Invalid ABC');
  return r.score;
}

function keyToFifths(key: { accidentals?: { acc: string }[] } | undefined): number {
  if (!key?.accidentals) return 0;
  let f = 0;
  for (const a of key.accidentals) {
    if (a.acc === 'sharp') f++;
    else if (a.acc === 'flat') f--;
  }
  return f;
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, '');
}

function round(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}
