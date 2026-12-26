import type { NoteEvent, ScoreNote } from '../types';
import { tiedLengthBeats } from '../score/events';
import type { HoldFault, HoldVerdict } from './types';
import type { TimingWindows } from './windows';

const EPS = 1e-6;
const MIN_WRITTEN = 0.4;
const HAND_REACH = 14;

export interface HoldRule {
  written: number;
  tolerance: number;
  shortest: number;
  endBeat: number;
  reachable: boolean;
}

export type HoldRules = (noteId: string, durationSec: (startBeat: number, beats: number) => number) => HoldRule | null;

export function createHoldRules(notes: readonly ScoreNote[], windows: TimingWindows, endBeat = Infinity): HoldRules {
  const sorted = [...notes].sort((a, b) => a.startBeat - b.startBeat);
  const byPitch = new Map<number, ScoreNote[]>();
  for (const n of sorted) {
    const samePitch = byPitch.get(n.midi);
    if (samePitch) samePitch.push(n);
    else byPitch.set(n.midi, [n]);
  }
  const spans = new Map<string, { startBeat: number; endBeat: number; reachable: boolean }>();
  sorted.forEach((note, i) => {
    if (note.grace || note.tiedFromPrevious) return;
    const samePitch = byPitch.get(note.midi)!;
    const strikes = samePitch.filter((n) => !n.tiedFromPrevious && n.startBeat > note.startBeat - EPS);
    const together = strikes.filter((n) => n.startBeat <= note.startBeat + EPS);
    const again = strikes[together.length]?.startBeat ?? Infinity;
    const end = Math.min(endBeat, again, Math.max(...together.map((n) => n.startBeat + tiedLengthBeats(samePitch, n))));
    let reachable = true;
    for (let j = i + 1; j < sorted.length && sorted[j].startBeat < end - EPS; j++) {
      const n = sorted[j];
      if (!n.tiedFromPrevious && n.hand === note.hand && n.startBeat > note.startBeat + EPS && Math.abs(n.midi - note.midi) > HAND_REACH) reachable = false;
    }
    spans.set(note.id, { startBeat: note.startBeat, endBeat: end, reachable });
  });
  return (noteId, durationSec) => {
    const span = spans.get(noteId);
    if (!span) return null;
    const written = durationSec(span.startBeat, span.endBeat - span.startBeat);
    if (written < MIN_WRITTEN - EPS) return null;
    const tolerance = 0.25 * written + windows.ok;
    return { written, tolerance, shortest: written - tolerance, endBeat: span.endBeat, reachable: span.reachable };
  };
}

export const heldEnough = (from: number, rule: HoldRule, until: number) => !rule.reachable || until >= from + rule.shortest;

export interface HoldMark {
  noteId: string;
  midi: number;
  verdict: HoldFault;
  time: number;
}

interface Press {
  midi: number;
  from: number;
  timed: boolean;
  noteId?: string;
  rule?: HoldRule;
  reachedAt?: number;
  keyUp?: number;
  soundEnd?: number;
  marked?: HoldFault;
  dropped?: boolean;
}

const pressKey = (midi: number, time: number) => `${midi}@${time}`;

export class HoldTracker {
  private pedalDown: boolean;
  private readonly judgeLong: boolean;
  private readonly presses = new Map<string, Press>();
  private readonly sounding = new Map<number, Press>();
  private seen = -Infinity;

  constructor(opts: { pedalDown: boolean; judgeLong: boolean }) {
    this.pedalDown = opts.pedalDown;
    this.judgeLong = opts.judgeLong;
  }

  event(e: NoteEvent): HoldMark[] {
    this.seen = Math.max(this.seen, e.time);
    const marks: HoldMark[] = [];
    if (e.kind === 'pedal') {
      if (e.midi !== 64) return marks;
      this.pedalDown = (e.velocity ?? 0) >= 0.5;
      if (!this.pedalDown) for (const p of this.sounding.values()) if (p.keyUp !== undefined) this.endSound(p, e.time, marks);
      return marks;
    }
    const current = this.sounding.get(e.midi);
    if (e.kind === 'noteOn') {
      if (current && e.source !== 'mic') this.endSound(current, e.time, marks);
      const press: Press = { midi: e.midi, from: e.time, timed: true };
      this.presses.set(pressKey(e.midi, e.time), press);
      this.sounding.set(e.midi, press);
    } else if (current && current.keyUp === undefined) {
      if (this.pedalDown) this.release(current, e.time, marks);
      else this.endSound(current, e.time, marks);
    }
    return marks;
  }

  attach(p: { noteId: string; midi: number; time: number; from: number; rule: HoldRule; timed: boolean }): void {
    const press = this.presses.get(pressKey(p.midi, p.time));
    if (!press) return;
    press.noteId = p.noteId;
    press.from = p.from;
    press.rule = p.rule;
    press.timed = p.timed;
  }

  reached(beat: number, time: number): void {
    for (const p of this.sounding.values()) {
      if (!p.timed && p.rule && p.rule.endBeat <= beat + EPS) p.reachedAt ??= time;
    }
  }

  dropSounding(): void {
    for (const p of this.sounding.values()) p.dropped = true;
  }

  tick(now: number): HoldMark[] {
    this.seen = Math.max(this.seen, now);
    const marks: HoldMark[] = [];
    for (const p of this.sounding.values()) {
      if (p.keyUp === undefined && p.rule && this.overheld(p, p.rule, now)) this.mark(p, 'long', now, marks);
    }
    return marks;
  }

  verdictAt(midi: number, playedTime: number, rule: HoldRule): HoldVerdict | undefined {
    const p = this.presses.get(pressKey(midi, playedTime));
    if (!p || p.dropped) return undefined;
    const long = p.keyUp === undefined ? p.marked === 'long' : this.overheld(p, rule, p.keyUp);
    if (long) return 'long';
    if (p.keyUp === undefined) return undefined;
    if (!this.cutShort(p, rule, p.soundEnd ?? this.seen)) return 'ok';
    return p.soundEnd === undefined ? undefined : 'short';
  }

  private cutShort(p: Press, rule: HoldRule, soundEnd: number): boolean {
    return p.reachedAt === undefined && !heldEnough(p.from, rule, soundEnd);
  }

  private overheld(p: Press, rule: HoldRule, keyDownUntil: number): boolean {
    const due = p.timed ? p.from + rule.written : p.reachedAt;
    return this.judgeLong && due !== undefined && keyDownUntil > due + rule.tolerance;
  }

  private release(p: Press, time: number, marks: HoldMark[]): void {
    p.keyUp = time;
    if (p.rule && this.overheld(p, p.rule, time)) this.mark(p, 'long', time, marks);
  }

  private endSound(p: Press, time: number, marks: HoldMark[]): void {
    if (p.keyUp === undefined) this.release(p, time, marks);
    p.soundEnd = time;
    this.sounding.delete(p.midi);
    if (p.rule && this.cutShort(p, p.rule, time)) this.mark(p, 'short', time, marks);
  }

  private mark(p: Press, verdict: HoldFault, time: number, marks: HoldMark[]): void {
    if (p.noteId === undefined || p.dropped || p.marked) return;
    p.marked = verdict;
    marks.push({ noteId: p.noteId, midi: p.midi, verdict, time });
  }
}
