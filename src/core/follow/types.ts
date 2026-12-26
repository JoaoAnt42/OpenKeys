import type { NoteEvent, ScoreEvent } from '../types';
import type { ExtraNote, NoteResult, TimingVerdict } from '../judge/types';
import type { HoldMark } from '../judge/hold';

export type FollowerFeedback =
  | { type: 'hit'; noteId: string; midi: number; verdict: TimingVerdict; offsetMs?: number; time: number; replay?: true }
  | { type: 'pressed'; noteId: string; midi: number; time: number; from: number }
  | { type: 'struck'; eventIndex: number }
  | ({ type: 'hold' } & HoldMark)
  | { type: 'wrong'; midi: number; nearNoteId?: string; time: number; confidence: number }
  | { type: 'extra'; midi: number; time: number; confidence: number }
  | { type: 'miss'; noteId: string; midi: number }
  | { type: 'uncertain'; noteId: string; midi: number }
  | { type: 'advance'; eventIndex: number }
  | { type: 'relocate'; eventIndex: number; retractedWrongs: number }
  | { type: 'done' };

export interface Follower {
  readonly kind: 'wait' | 'playalong' | 'followme';
  readonly timingJudged: boolean;
  onNote(e: NoteEvent): FollowerFeedback[];
  tick(now: number): FollowerFeedback[];
  /** Score position for the views (beats). */
  viewBeat(now: number): number;
  /** The next event(s) the learner should play (for upcoming-key highlights). */
  upcoming(now: number): ScoreEvent[];
  /** Score notes still expected in the timing window (tells the mic detector what to listen for). */
  expectedNear(now: number): { id: string; midi: number; time: number }[];
  finish(now: number): { results: NoteResult[]; extras: ExtraNote[] };
  readonly done: boolean;
}
