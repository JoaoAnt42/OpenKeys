import type { NoteEvent, ScoreEvent, ScoreNote } from '../types';
import type { ExtraNote, NoteResult } from '../judge/types';
import type { HoldRule, HoldRules } from '../judge/hold';
import { buildMoments, buildScoreEvents } from '../score/events';
import { clamp } from '../music';
import type { Follower, FollowerFeedback } from './types';

export interface WaitOptions {
  /** Notes struck within this window (s) count as one chord. */
  chordWindow: number;
  /** Is the key still held (MIDI/virtual) or still ringing (mic)? Lets learners find chord notes one by one. */
  isHeld: (midi: number, now: number) => boolean;
  /** Minimum confidence for a mic note to count. */
  minConfidence: number;
  /** Repeat from the first event after the last (loop drill in wait mode). */
  loop: boolean;
  hold?: { rules: HoldRules; durationSec: (startBeat: number, beats: number) => number };
}

/**
 * Wait (step) mode: the music stops at each event until the right note(s) are played. Wrong
 * notes are logged but do not advance. Verdicts are first-try: a note struck with no wrong notes
 * before it at that event is "perfect"; otherwise "wrong" with the first wrong pitch recorded.
 */
export class WaitFollower implements Follower {
  readonly kind = 'wait';
  readonly timingJudged = false;
  readonly moments: ScoreEvent[];
  index = 0;
  pass = 0;
  private struck = new Map<number, number>(); // midi -> time
  private firstWrong: { midi: number; time: number } | null = null;
  private results = new Map<string, NoteResult>();
  private prevBeat: number;
  private moveTime = -1;
  private glideTime = -1;
  private waiting = new Map<number, { from: number; rule: HoldRule }>();
  private kept = new Set<number>();
  private sent = new Set<number>();
  private tried = new Map<string, NoteResult>();
  private clock: { from: number; seconds: number; endBeat: number } | null = null;
  private early = new Map<number, { time: number; confidence: number }>();
  private earlyWrong: { midi: number; time: number } | null = null;
  done = false;

  constructor(notes: readonly ScoreNote[], private readonly opts: WaitOptions) {
    this.moments = buildMoments(buildScoreEvents(notes));
    this.prevBeat = this.moments[0]?.startBeat ?? 0;
    if (this.moments.length === 0) this.done = true;
  }

  get current(): ScoreEvent | null {
    return this.moments[this.index] ?? null;
  }

  get holding(): string[] {
    return this.current?.notes.filter((n) => this.waiting.has(n.midi)).map((n) => n.id) ?? [];
  }

  onNote(e: NoteEvent): FollowerFeedback[] {
    if (this.done) return [];
    const out = this.settle(e.time);
    if (e.kind === 'noteOn') {
      if (e.confidence >= this.opts.minConfidence) out.push(...this.press(e.midi, e.time, e.confidence));
      return out;
    }
    if (e.kind === 'noteOff') this.early.delete(e.midi);
    for (const midi of [...this.waiting.keys()]) if (!this.opts.isHeld(midi, e.time)) out.push(...this.lift(midi, e.time));
    if (!this.clock) this.dropLiftedChordNotes(e.time);
    return out;
  }

  private dropLiftedChordNotes(time: number): void {
    for (const n of this.current?.notes ?? []) {
      if (!this.kept.has(n.midi) && this.blockingRule(n) && !this.opts.isHeld(n.midi, time)) this.struck.delete(n.midi);
    }
  }

  private press(midi: number, time: number, confidence: number): FollowerFeedback[] {
    const out = this.lift(midi, time);
    if (!this.clock) return [...out, ...this.strike(midi, time, confidence, time)];
    const next = this.moments[this.index + 1] ?? (this.opts.loop ? this.moments[0] : undefined);
    if (next?.notes.some((n) => n.midi === midi)) {
      this.early.set(midi, { time, confidence });
      if ([...this.waiting.values()].every((w) => this.heldEnough(w, time))) out.push(...this.advance(time));
    } else if (next && !this.current!.notes.some((n) => n.midi === midi) && !this.justPlayed(midi, time)) {
      this.earlyWrong ??= { midi, time };
      out.push({ type: 'wrong', midi, nearNoteId: nearestByPitch(next.notes, midi)?.id, time, confidence });
    }
    return out;
  }

  private strike(midi: number, time: number, confidence: number, at: number): FollowerFeedback[] {
    const cur = this.current;
    if (!cur) return [];
    const note = cur.notes.find((n) => n.midi === midi);
    const out: FollowerFeedback[] = [];
    if (!note) {
      if (this.justPlayed(midi, time)) return [];
      if (!this.firstWrong) this.firstWrong = { midi, time };
      const near = nearestByPitch(cur.notes.filter((n) => !this.struck.has(n.midi)), midi) ?? nearestByPitch(cur.notes, midi);
      out.push({ type: 'wrong', midi, nearNoteId: near?.id, time, confidence });
      return out;
    }
    if (!this.struck.has(midi)) {
      const first = this.tried.get(note.id);
      if (first) {
        if (!this.sent.has(midi)) first.playedTime = time;
        out.push({ type: 'hit', noteId: note.id, midi, verdict: first.verdict === 'perfect' ? 'perfect' : 'ok', time, replay: true });
      } else {
        const prevResult = this.results.get(note.id);
        const r: NoteResult = {
          noteId: note.id,
          midi,
          hand: note.hand,
          measure: note.measure,
          startBeat: note.startBeat,
          verdict: this.firstWrong ? 'wrong' : 'perfect',
          playedMidi: this.firstWrong?.midi,
          playedTime: time,
          confidence,
        };
        // Keep the first pass's verdict for the take; later loop passes only update if better.
        if (!prevResult || this.pass === 0 || r.verdict === 'perfect') this.results.set(note.id, r);
        if (this.opts.hold) this.tried.set(note.id, r);
        out.push({ type: 'hit', noteId: note.id, midi, verdict: r.verdict === 'perfect' ? 'perfect' : 'ok', time });
      }
    }
    this.struck.set(midi, time);
    // Complete when every note is struck, and either all within the chord window or still held.
    const open = cur.notes.filter((n) => !this.kept.has(n.midi));
    if (open.every((n) => this.struck.has(n.midi))) {
      const times = open.map((n) => this.struck.get(n.midi)!);
      const spread = Math.max(...times) - Math.min(...times);
      const held = open.every((n) => this.struck.get(n.midi)! >= at - this.opts.chordWindow || this.opts.isHeld(n.midi, at));
      if (spread <= this.opts.chordWindow || held) {
        out.push(...this.complete(at));
      } else {
        // Drop notes that were released long ago: they must be played together.
        for (const n of open) if (!this.opts.isHeld(n.midi, at) && this.struck.get(n.midi)! < at - this.opts.chordWindow) this.struck.delete(n.midi);
      }
    }
    return out;
  }

  private justPlayed(midi: number, time: number): boolean {
    // Re-striking a note of the previous event right after advancing is not a mistake.
    const prev = this.moments[this.index - 1];
    return !!prev && prev.notes.some((n) => n.midi === midi) && time - this.moveTime < 0.25;
  }

  private blockingRule(note: ScoreNote): HoldRule | null {
    const hold = this.opts.hold;
    if (!hold) return null;
    const secPerBeat = hold.durationSec(note.startBeat, 1);
    const rule = hold.rules(note.id, hold.durationSec);
    const next = this.moments[this.index + 1];
    return rule && (!next || (rule.endBeat - next.startBeat) * secPerBeat <= rule.tolerance) ? rule : null;
  }

  private complete(at: number): FollowerFeedback[] {
    if (!this.opts.hold) return this.advance(at);
    const out: FollowerFeedback[] = this.sent.size ? [] : [{ type: 'struck', eventIndex: this.index }];
    let seconds = 0;
    let endBeat = 0;
    for (const n of this.current!.notes) {
      if (this.kept.has(n.midi)) continue;
      const rule = this.blockingRule(n);
      if (rule) {
        this.waiting.set(n.midi, { from: at, rule });
        seconds = Math.max(seconds, rule.written);
        endBeat = Math.max(endBeat, rule.endBeat);
      } else if (this.sent.has(n.midi)) continue;
      this.sent.add(n.midi);
      out.push({ type: 'pressed', noteId: n.id, midi: n.midi, time: this.struck.get(n.midi)!, from: at });
    }
    if (!this.waiting.size) return [...out, ...this.advance(at)];
    this.clock = { from: at, seconds, endBeat };
    return out;
  }

  private heldEnough({ from, rule }: { from: number; rule: HoldRule }, time: number): boolean {
    return !rule.reachable || time >= from + rule.shortest;
  }

  private lift(midi: number, time: number): FollowerFeedback[] {
    const w = this.waiting.get(midi);
    if (!w) return [];
    this.waiting.delete(midi);
    if (this.heldEnough(w, time)) {
      this.kept.add(midi);
      return this.settle(time);
    }
    this.prevBeat = this.viewBeat(time);
    this.glideTime = time;
    this.clock = null;
    this.struck.delete(midi);
    return [];
  }

  private settle(now: number): FollowerFeedback[] {
    if (!this.clock) return [];
    for (const w of this.waiting.values()) if (now < w.from + w.rule.written) return [];
    return this.advance(now);
  }

  private advance(time: number): FollowerFeedback[] {
    const wraps = this.opts.loop && this.index + 1 >= this.moments.length;
    this.prevBeat = wraps ? this.moments[0].startBeat : this.viewBeat(time);
    this.moveTime = time;
    this.glideTime = time;
    this.forgetUnheld();
    this.index++;
    this.struck.clear();
    this.waiting.clear();
    this.kept.clear();
    this.sent.clear();
    this.tried.clear();
    this.clock = null;
    this.firstWrong = this.earlyWrong;
    this.earlyWrong = null;
    const early = [...this.early];
    this.early.clear();
    if (this.index >= this.moments.length) {
      if (!this.opts.loop) {
        this.done = true;
        return [{ type: 'advance', eventIndex: this.index }, { type: 'done' }];
      }
      this.index = 0;
      this.pass++;
    }
    const out: FollowerFeedback[] = [{ type: 'advance', eventIndex: this.index }];
    for (const [midi, p] of early) out.push(...this.strike(midi, p.time, p.confidence, time));
    return out;
  }

  /** A chord note let go before the whole chord was down never started a hold that could be judged. */
  private forgetUnheld(): void {
    for (const r of this.tried.values()) if (!this.sent.has(r.midi)) r.playedTime = undefined;
  }

  /** Skip the current event (learner gives up on it). */
  skip(now: number): FollowerFeedback[] {
    const cur = this.current;
    if (!cur) return [];
    const out: FollowerFeedback[] = [];
    for (const n of cur.notes) {
      if (!this.results.has(n.id)) {
        this.results.set(n.id, { noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: 'missed', confidence: 1 });
        out.push({ type: 'miss', noteId: n.id, midi: n.midi });
      }
    }
    return [...out, ...this.advance(now)];
  }

  tick(now: number): FollowerFeedback[] {
    return this.settle(now);
  }

  viewBeat(now: number): number {
    const target = this.current?.startBeat ?? Math.max(this.prevBeat, this.moments[this.moments.length - 1]?.startBeat ?? 0);
    const until = this.moments[this.index + 1]?.startBeat ?? (this.opts.loop ? undefined : this.clock?.endBeat);
    const held = this.clock && until !== undefined ? (until - target) * clamp((now - this.clock.from) / this.clock.seconds, 0, 1) : 0;
    if (this.glideTime < 0) return target + held;
    const from = this.prevBeat;
    // Long notes travel further, so they get a little longer; a jump would lose the eye.
    const glide = Math.min(0.36, 0.16 + 0.05 * Math.abs(target - from));
    const k = clamp((now - this.glideTime) / glide, 0, 1);
    const ease = 1 - (1 - k) * (1 - k);
    return from + (target - from) * ease + held;
  }

  upcoming(): ScoreEvent[] {
    const cur = this.current;
    if (!cur) return [];
    return [{ ...cur, notes: cur.notes.filter((n) => !this.struck.has(n.midi)) }];
  }

  expectedNear(now: number) {
    const cur = this.current;
    return cur ? cur.notes.filter((n) => !this.struck.has(n.midi)).map((n) => ({ id: n.id, midi: n.midi, time: now, beat: n.startBeat })) : [];
  }

  finish(): { results: NoteResult[]; extras: ExtraNote[] } {
    this.forgetUnheld();
    // Only notes the learner reached are judged.
    return { results: [...this.results.values()], extras: [] };
  }
}

function nearestByPitch(notes: readonly ScoreNote[], midi: number): ScoreNote | undefined {
  let best: ScoreNote | undefined;
  for (const n of notes) if (!best || Math.abs(n.midi - midi) < Math.abs(best.midi - midi)) best = n;
  return best;
}
