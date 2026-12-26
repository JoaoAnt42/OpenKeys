import type { TimingVerdict } from '../../core/judge/types';
import { OK } from '../design/palette';
import type { IconName } from '../components/Icon';

export interface WrongMark {
  midi: number;
  /** Score note it was played instead of (for ghost noteheads). */
  nearNoteId?: string;
  beat: number;
}

/**
 * Practice view state read by the sheet, falling notes and keyboard at 60 fps, outside React.
 */
class PracticeLive {
  getBeat: () => number = () => 0;
  /** Seconds per beat at practice tempo (falling-notes speed). */
  secPerBeat = 0.5;
  marks = new Map<string, TimingVerdict>();
  wrongs: WrongMark[] = [];
  holds = new Map<string, 'short' | 'long'>();
  overheld = new Map<number, string>();
  /** Brief hit-line flashes: midi -> {kind, until (performance.now ms)} */
  flashes = new Map<number, { kind: 'hit' | 'wrong' | 'missed'; until: number }>();
  loop: { startBeat: number; endBeat: number } | null = null;
  running = false;
  /** Set while a take counts in: the beat the music starts on and how long the count-in is. */
  countIn: { startBeat: number; beats: number } | null = null;
  private listeners = new Set<() => void>();
  version = 0;

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  changed() {
    this.version++;
    for (const cb of this.listeners) cb();
  }

  mark(noteId: string, v: TimingVerdict) {
    this.marks.set(noteId, v);
    this.changed();
  }

  hold(noteId: string, midi: number, verdict: 'short' | 'long') {
    this.holds.set(noteId, verdict);
    if (verdict === 'long') this.overheld.set(midi, noteId);
    this.changed();
  }

  addWrong(w: WrongMark) {
    this.wrongs.push(w);
    if (this.wrongs.length > 200) this.wrongs.shift();
    this.changed();
  }

  flash(midi: number, kind: 'hit' | 'wrong' | 'missed', ms = 220) {
    this.flashes.set(midi, { kind, until: performance.now() + ms });
  }

  clearMarks() {
    this.marks.clear();
    this.wrongs = [];
    this.holds.clear();
    this.overheld.clear();
  }

  reset() {
    this.clearMarks();
    this.flashes.clear();
    this.changed();
  }
}

export const practiceLive = new PracticeLive();

export const VERDICT_STYLE: Record<TimingVerdict, { color: string; icon: IconName; label: string }> = {
  perfect: { color: 'var(--good)', icon: 'check', label: 'Perfect' },
  good: { color: 'var(--good)', icon: 'check', label: 'Good' },
  ok: { color: 'var(--good)', icon: 'check', label: 'OK' },
  early: { color: 'var(--warn)', icon: 'arrow-left', label: 'Early' },
  late: { color: 'var(--warn)', icon: 'arrow-right', label: 'Late' },
  wrong: { color: 'var(--bad)', icon: 'x', label: 'Wrong note' },
  missed: { color: 'var(--bad)', icon: 'circle', label: 'Missed' },
  extra: { color: 'var(--bad)', icon: 'plus', label: 'Extra' },
  uncertain: { color: 'var(--unsure)', icon: 'minus', label: 'Unsure' },
};

export const HOLD_WORD = { short: 'Short', long: 'Long' } as const;

/** Concrete colours for canvas/SVG drawing (CSS variables don't work inside OSMD's SVG fills). */
export function verdictHex(v: TimingVerdict, dark: boolean): string {
  switch (v) {
    case 'perfect':
    case 'good':
    case 'ok':
      return dark ? OK.greenBright : OK.green;
    case 'early':
    case 'late':
      return dark ? OK.hairline : OK.charcoal;
    case 'uncertain':
      return OK.stone;
    default:
      return OK.red;
  }
}
