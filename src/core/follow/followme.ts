import type { InputSource, NoteEvent, ScoreEvent, ScoreNote } from '../types';
import type { ExtraNote, NoteResult } from '../judge/types';
import { classifyOffset, FOLLOW_ME_WINDOW_TEMPO, windowsFor } from '../judge/windows';
import type { TimingPreset } from '../settings';
import { buildMoments, buildScoreEvents } from '../score/events';
import { clamp } from '../music';
import type { Follower, FollowerFeedback } from './types';

const RESTART_MOMENTS = 3;
const RECENT_PRESSES = 24;

interface Press {
  midi: number;
  time: number;
  confidence: number;
  velocity?: number;
  /** The furthest moment waited for when the key was pressed. */
  due: number;
  judged: string[];
  /** The wrong key that spoiled the notes it judged. */
  spoiledBy: Press | null;
  wrong: boolean;
}

interface Restart {
  first: number;
  played: Press[][];
}

export interface FollowMeOptions {
  preset: TimingPreset;
  source: InputSource;
  /** Written seconds per beat at the chosen practice tempo (initial estimate). */
  initialSecPerBeat: number;
  chordWindow: number;
  minConfidence: number;
  /** Measures to look back when the learner restarts a phrase. */
  relocateLookbackBeats: number;
}

/**
 * Follow-me: no fixed tempo; the app follows the learner. An online alignment over score
 * positions (a small HMM-like search: stay / advance / skip one / jump back) tracks the position,
 * and an exponentially smoothed local tempo is estimated from matched onsets. Timing is judged
 * against the learner's own local tempo, so rubato is fine; a sudden restart of a phrase is
 * detected by matching the last few played pitches against the previous measures.
 */
export class FollowMeFollower implements Follower {
  readonly kind = 'followme';
  readonly timingJudged = true;
  readonly moments: ScoreEvent[];
  index = 0;
  private spb: number;
  private last: { beat: number; time: number } | null = null;
  private struck = new Map<number, number>();
  private furthest = 0;
  private chordOpener: Press | null = null;
  private recent: Press[] = [];
  private results = new Map<string, NoteResult>();
  private extras: ExtraNote[] = [];
  private wrongForCurrent: Press | null = null;
  done = false;

  constructor(notes: readonly ScoreNote[], private readonly opts: FollowMeOptions) {
    this.moments = buildMoments(buildScoreEvents(notes));
    this.spb = opts.initialSecPerBeat;
    if (!this.moments.length) this.done = true;
  }

  get localSecPerBeat(): number {
    return this.spb;
  }

  onNote(e: NoteEvent): FollowerFeedback[] {
    if (e.kind !== 'noteOn' || this.done || e.confidence < this.opts.minConfidence) return [];
    const press: Press = { midi: e.midi, time: e.time, confidence: e.confidence, velocity: e.velocity, due: (this.furthest = Math.max(this.furthest, this.index)), judged: [], spoiledBy: null, wrong: false };
    this.recent.push(press);
    if (this.recent.length > RECENT_PRESSES) this.recent.shift();
    return this.strike(press);
  }

  private strike(press: Press): FollowerFeedback[] {
    const { midi, time, confidence } = press;
    const out: FollowerFeedback[] = [];
    const cur = this.moments[this.index];
    if (!cur) return out;

    // Chord in progress timed out: close it (unstruck notes are missed).
    if (this.struck.size && time - this.chordOpener!.time > this.opts.chordWindow * 2.5) out.push(...this.complete(press));

    const c = this.moments[this.index];
    if (!c) return out;
    if (c.notes.some((n) => n.midi === midi) && !this.struck.has(midi)) {
      if (!this.struck.size) this.chordOpener = press;
      this.struck.set(midi, time);
      const noteId = this.record(c, press);
      out.push({ type: 'pressed', noteId, midi, time, from: time });
      if (c.notes.every((n) => this.struck.has(n.midi))) out.push(...this.complete());
      return out;
    }
    // Restarted a phrase? (checked first: three matching moments are stronger evidence than one)
    const restart = this.findRestart();
    if (restart) return [...out, ...this.restart(restart)];
    // Skipped ahead by one or two events?
    for (let k = 1; k <= 2; k++) {
      const ahead = this.moments[this.index + k];
      if (ahead && ahead.notes.some((n) => n.midi === midi)) {
        for (let j = 0; j < k; j++) out.push(...this.complete(press));
        return [...out, ...this.strike(press)];
      }
    }
    // Wrong note.
    this.wrongForCurrent ??= press;
    press.wrong = true;
    const near = c.notes.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
    out.push({ type: 'wrong', midi, nearNoteId: near.id, time, confidence });
    return out;
  }

  private restart({ first, played }: Restart): FollowerFeedback[] {
    const all = played.flat();
    const from = this.moments[first].notes[0].startBeat - 1e-4;
    const retractedWrongs = all.filter((p) => p.wrong).length;
    // The first presses of a restart were judged as mistakes further on, before it was recognised.
    for (const press of all) {
      if (press.spoiledBy && !all.includes(press.spoiledBy)) continue;
      for (const id of press.judged) if (this.results.get(id)!.startBeat >= from) this.results.delete(id);
      press.judged = [];
      press.wrong = false;
    }
    this.struck.clear();
    this.last = null; // re-anchor tempo at the next onset
    this.wrongForCurrent = null;
    played.forEach((presses, i) => {
      const moment = this.moments[first + i];
      for (const press of presses) this.record(moment, press);
      if (i < played.length - 1) this.miss(moment, presses[0]);
    });
    this.index = first + played.length - 1;
    const current = played.at(-1)!;
    this.chordOpener = current[0];
    for (const press of current) this.struck.set(press.midi, press.time);
    const out: FollowerFeedback[] = [{ type: 'relocate', eventIndex: this.index, retractedWrongs }];
    if (this.moments[this.index].notes.every((n) => this.struck.has(n.midi))) out.push(...this.complete());
    return out;
  }

  private miss(ev: ScoreEvent, press: Press): ScoreNote[] {
    const missed = ev.notes.filter((n) => !this.struck.has(n.midi) && !this.results.has(n.id));
    for (const n of missed) {
      this.results.set(n.id, { noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: 'missed', confidence: 1 });
      press.judged.push(n.id);
    }
    return missed;
  }

  private record(ev: ScoreEvent, press: Press): string {
    const { midi, time, confidence, velocity } = press;
    const n = ev.notes.find((x) => x.midi === midi)!;
    if (this.results.has(n.id)) return n.id;
    press.judged.push(n.id);
    let verdict: NoteResult['verdict'] = 'perfect';
    let offsetMs: number | undefined;
    if (this.last) {
      const expected = this.last.time + (ev.startBeat - this.last.beat) * this.spb;
      const off = time - expected;
      offsetMs = off * 1000;
      // Judge against the learner's own tempo, with relaxed windows (rubato is musical).
      const w = windowsFor({ preset: this.opts.preset, tempoFactor: FOLLOW_ME_WINDOW_TEMPO, source: this.opts.source, grace: n.grace, arpeggiate: n.arpeggiate });
      verdict = classifyOffset(off, w);
    }
    if (this.wrongForCurrent) verdict = 'wrong';
    press.spoiledBy = this.wrongForCurrent;
    this.results.set(n.id, {
      noteId: n.id,
      midi,
      hand: n.hand,
      measure: n.measure,
      startBeat: n.startBeat,
      verdict,
      offsetMs,
      playedMidi: this.wrongForCurrent?.midi,
      playedTime: time,
      velocity,
      confidence,
    });
    return n.id;
  }

  private complete(missedBy?: Press): FollowerFeedback[] {
    const ev = this.moments[this.index];
    const out: FollowerFeedback[] = [];
    if (!ev) return out;
    if (missedBy) for (const n of this.miss(ev, this.struck.size ? this.chordOpener! : missedBy)) out.push({ type: 'miss', noteId: n.id, midi: n.midi });
    if (this.struck.size) {
      const onset = Math.min(...this.struck.values());
      if (this.last && ev.startBeat > this.last.beat) {
        const observed = (onset - this.last.time) / (ev.startBeat - this.last.beat);
        const ratio = clamp(observed / this.spb, 0.6, 1.6);
        this.spb = this.spb * (0.7 + 0.3 * ratio);
      }
      this.last = { beat: ev.startBeat, time: onset };
    }
    this.struck.clear();
    this.wrongForCurrent = null;
    this.index++;
    out.push({ type: 'advance', eventIndex: this.index });
    if (this.index >= this.moments.length) {
      this.done = true;
      out.push({ type: 'done' });
    }
    return out;
  }

  /** Finds where the last few played pitches match the score in the recent past. */
  private findRestart(): Restart | null {
    const curBeat = this.moments[this.index]?.startBeat ?? 0;
    for (let k = this.index - 1; k >= RESTART_MOMENTS - 1; k--) {
      if (curBeat - this.moments[k].startBeat > this.opts.relocateLookbackBeats) break;
      const played = this.playedUpTo(k);
      if (played.length >= RESTART_MOMENTS) return { first: k - played.length + 1, played };
    }
    return null;
  }

  private playedUpTo(k: number): Press[][] {
    const played: Press[][] = [];
    const fits = (m: number, press: Press) => press.due > m && !!this.moments[m]?.notes.some((n) => n.midi === press.midi);
    for (let i = this.recent.length - 1; i >= 0; i--) {
      const press = this.recent[i];
      const at = k - played.length + 1;
      if (played.length && fits(at, press) && !played[0].some((p) => p.midi === press.midi)) played[0].unshift(press);
      else if (fits(at - 1, press)) played.unshift([press]);
      else break;
    }
    return played;
  }

  tick(): FollowerFeedback[] {
    return [];
  }

  viewBeat(now: number): number {
    const cur = this.moments[this.index];
    if (!this.last) return cur?.startBeat ?? this.moments[this.moments.length - 1]?.startBeat ?? 0;
    const est = this.last.beat + (now - this.last.time) / this.spb;
    return Math.min(est, cur?.startBeat ?? est);
  }

  upcoming(): ScoreEvent[] {
    const cur = this.moments[this.index];
    return cur ? [{ ...cur, notes: cur.notes.filter((n) => !this.struck.has(n.midi)) }] : [];
  }

  expectedNear(now: number) {
    const cur = this.moments[this.index];
    return cur ? cur.notes.filter((n) => !this.struck.has(n.midi)).map((n) => ({ id: n.id, midi: n.midi, time: now, beat: n.startBeat })) : [];
  }

  finish(): { results: NoteResult[]; extras: ExtraNote[] } {
    return { results: [...this.results.values()], extras: this.extras };
  }
}
