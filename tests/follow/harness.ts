import { InputBus } from '../../src/core/input/bus';
import { Player, type TickSource } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import { PracticeSession, type SessionConfig } from '../../src/core/session';
import type { Score } from '../../src/core/types';

export class Ticks implements TickSource {
  cbs = new Set<() => void>();
  onTick(cb: () => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }
  run() {
    for (const cb of [...this.cbs]) cb();
  }
}

const base: SessionConfig = {
  mode: 'wait',
  hands: 'R',
  tempoFactor: 1,
  range: null,
  loop: false,
  ramp: { enabled: false, start: 0.6, step: 0.05, target: 1 },
  preset: 'standard',
  source: 'midi',
  accompaniment: true,
  appAudioAllowed: true,
  metronome: false,
  subdivision: 1,
  countInBars: 0,
  chordWindow: 0.12,
  confidenceThreshold: 0.55,
};

export function sessionHarness(score: Score, cfg: Partial<SessionConfig> = {}) {
  let t = 1;
  const ticks = new Ticks();
  const sink = new RecordingSink();
  const player = new Player(() => t, ticks, sink, sink);
  player.setScore(score);
  const bus = new InputBus();
  const played: number[] = [];
  const s = new PracticeSession(score, { ...base, ...cfg }, {
    player,
    now: () => t,
    onTick: (cb) => ticks.onTick(cb),
    isHeld: (midi) => bus.isSounding(midi),
    pedalDown: () => bus.sustain,
    playNow: (notes) => played.push(...notes.map((n) => n.midi)),
  });
  bus.events.on((e) => s.handleNote(e));
  const runTo = (until: number, onTime?: (t: number) => void) => {
    while (t < until - 1e-9) {
      t += 0.01;
      onTime?.(t);
      ticks.run();
    }
  };
  return { s, bus, player, played, score, now: () => t, runTo };
}
