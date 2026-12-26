import type { NoteEvent, ScoreNote } from '../types';
import type { HoldVerdict } from './types';
import type { TimingWindows } from './windows';

export type { HoldVerdict };

export interface HoldRule {
  written: number;
  tolerance: number;
  shortest: number;
  endBeat: number;
  reachable: boolean;
}

export type HoldRules = (noteId: string, secPerBeat: number) => HoldRule | null;

export function createHoldRules(_notes: readonly ScoreNote[], _windows: TimingWindows, _endBeat?: number): HoldRules {
  return () => null;
}

export interface HoldMark {
  noteId: string;
  midi: number;
  verdict: 'short' | 'long';
  time: number;
}

export class HoldTracker {
  constructor(_opts: { pedalDown: boolean; judgeLong: boolean }) {}

  event(_e: NoteEvent): HoldMark[] {
    return [];
  }

  attach(_p: { noteId: string; midi: number; time: number; from: number; rule: HoldRule; timed: boolean }): void {}

  reached(_beat: number, _time: number): void {}

  drop(_noteId: string): void {}

  tick(_now: number): HoldMark[] {
    return [];
  }

  verdictAt(_midi: number, _playedTime: number, _rule: HoldRule): HoldVerdict | undefined {
    return undefined;
  }
}
