import { describe, expect, it } from 'vitest';
import type { FollowerFeedback } from '../../src/core/follow/types';
import type { SessionConfig } from '../../src/core/session';
import type { NoteEvent, Score } from '../../src/core/types';
import { piece, type Written } from '../synth';
import { sessionHarness } from './harness';

function harness(score: Score, cfg: Partial<SessionConfig> = {}, { pedalDown = false } = {}) {
  const h = sessionHarness(score, cfg);
  const { s, played, now } = h;
  const log: FollowerFeedback[] = [];
  s.feedback.on((fb) => log.push(fb));
  const pedal = (down: boolean) => h.bus.push({ kind: 'pedal', midi: 64, time: now(), velocity: down ? 1 : 0, confidence: 1, source: 'midi' });
  if (pedalDown) pedal(true);
  s.start();
  const send = (kind: NoteEvent['kind'], midi: number) => h.bus.push({ kind, midi, time: now(), velocity: kind === 'noteOn' ? 0.6 : 0, confidence: 1, source: 'midi' });
  return {
    s,
    played,
    now,
    down(...midis: number[]) {
      for (const m of midis) send('noteOn', m);
    },
    up(...midis: number[]) {
      for (const m of midis) send('noteOff', m);
    },
    wait(seconds: number) {
      h.runTo(now() + seconds);
    },
    pedal,
    viewBeat: () => s.viewBeat(now()),
    advances: () => log.flatMap((f) => (f.type === 'advance' ? [f.eventIndex] : [])),
    holds: () => log.flatMap((f) => (f.type === 'hold' ? [{ noteId: f.noteId, midi: f.midi, verdict: f.verdict, time: f.time }] : [])),
    hits: () => log.flatMap((f) => (f.type === 'hit' ? [{ noteId: f.noteId, verdict: f.verdict, replay: f.replay ?? false }] : [])),
    wrongs: () => log.filter((f) => f.type === 'wrong').length,
    upcoming: () => s.upcoming(now()).flatMap((e) => e.notes.map((n) => n.midi)).sort((a, b) => a - b),
    results: () => Object.fromEntries((s.stop()?.notes ?? []).map((r) => [r.noteId, r])),
  };
}

const longThenNext = () => piece([[0, 4, 60], [4, 1, 62]]);

describe('wait mode holds the music', () => {
  it.each([
    { tempoFactor: 1, written: 2 },
    { tempoFactor: 0.5, written: 4 },
  ])('stays on a held long note until its written length has passed (tempo $tempoFactor)', ({ tempoFactor, written }) => {
    const h = harness(longThenNext(), { tempoFactor });
    h.down(60);
    h.wait(written - 0.2);
    expect(h.advances()).toEqual([]);
    h.wait(0.3);
    expect(h.advances()).toEqual([1]);
    expect(h.upcoming()).toEqual([62]);
    h.up(60);
    expect(h.holds()).toEqual([]);
    expect(h.results().n0.hold).toBe('ok');
  });

  it.each([62, 60])('asks for a note let go early again and marks it (next pitch %i)', (next) => {
    const h = harness(piece([[0, 4, 60], [4, 1, next]]));
    h.down(60);
    h.wait(1);
    const released = h.now();
    h.up(60);
    expect(h.holds()).toEqual([{ noteId: 'n0', midi: 60, verdict: 'short', time: released }]);
    h.wait(3);
    expect(h.advances()).toEqual([]);
    expect(h.upcoming()).toEqual([60]);
    h.down(60);
    expect(h.hits().map((x) => x.noteId)).toEqual(['n0', 'n0']);
    h.wait(1.8);
    expect(h.advances()).toEqual([]);
    h.wait(0.3);
    expect(h.advances()).toEqual([1]);
    expect(h.upcoming()).toEqual([next]);
  });

  it('moves on when the key comes up a little before the written end', () => {
    const h = harness(longThenNext());
    h.down(60);
    h.wait(1.7);
    expect(h.advances()).toEqual([]);
    h.up(60);
    expect(h.advances()).toEqual([1]);
    expect(h.holds()).toEqual([]);
    expect(h.results().n0.hold).toBe('ok');
  });

  it('moves on when the next note is pressed a little before the written end', () => {
    const h = harness(longThenNext());
    h.down(60);
    h.wait(1.7);
    expect(h.advances()).toEqual([]);
    h.down(62);
    expect(h.advances()).toEqual([1]);
    expect(h.hits().map((x) => x.noteId)).toEqual(['n0', 'n1']);
    h.wait(0.1);
    h.up(60);
    expect(h.wrongs()).toBe(0);
    expect(h.holds()).toEqual([]);
    expect(h.results().n0.hold).toBe('ok');
  });

  it('does not grade the next note pressed too soon and counts it when the hold ends', () => {
    const h = harness(piece([[0, 4, 60], [4, 1, 62], [5, 1, 64]]));
    h.down(60);
    h.wait(0.8);
    h.down(62);
    expect({ advances: h.advances(), hits: h.hits().map((x) => x.noteId), wrongs: h.wrongs() }).toEqual({ advances: [], hits: ['n0'], wrongs: 0 });
    h.wait(1.3);
    expect(h.advances()).toEqual([1]);
    expect(h.hits()).toEqual([
      { noteId: 'n0', verdict: 'perfect', replay: false },
      { noteId: 'n1', verdict: 'perfect', replay: false },
    ]);
    h.up(60);
    expect(h.wrongs()).toBe(0);
    expect(h.results().n1.verdict).toBe('perfect');
  });

  it('does not count a too-soon next note that is no longer down when the hold ends', () => {
    const h = harness(longThenNext());
    h.down(60);
    h.wait(0.8);
    h.down(62);
    h.wait(0.2);
    h.up(62);
    expect(h.advances()).toEqual([]);
    h.wait(1.1);
    expect(h.advances()).toEqual([1]);
    expect(h.upcoming()).toEqual([62]);
    expect(h.hits().map((x) => x.noteId)).toEqual(['n0']);
    expect(h.wrongs()).toBe(0);
  });

  it('lets the melody move on above a held bass note', () => {
    const h = harness(piece([[0, 1, 64], [1, 1, 65], [2, 1, 67], [3, 1, 69]], [[0, 4, 48]]), { hands: 'both' });
    h.down(48, 64);
    h.wait(0.2);
    expect(h.advances()).toEqual([]);
    h.wait(0.35);
    h.up(64);
    h.down(65);
    h.wait(0.55);
    h.up(65);
    h.down(67);
    h.wait(0.55);
    expect(h.advances()).toEqual([1, 2, 3]);
    h.up(48);
    expect(h.holds()).toEqual([]);
  });

  it('only marks a bass note let go early under the melody', () => {
    const h = harness(piece([[0, 1, 64], [1, 1, 65]], [[0, 4, 48]]), { hands: 'both' });
    h.down(48, 64);
    h.wait(0.2);
    h.up(48);
    expect(h.holds().map((x) => [x.midi, x.verdict])).toEqual([[48, 'short']]);
    h.wait(0.35);
    expect(h.advances()).toEqual([1]);
    expect(h.upcoming()).toEqual([65]);
  });

  it('waits for a long bass note that ends where the next note starts', () => {
    const h = harness(piece([[0, 1, 64], [4, 1, 65]], [[0, 4, 48]]), { hands: 'both' });
    h.down(48, 64);
    h.wait(0.6);
    h.up(64);
    h.wait(1.2);
    expect(h.advances()).toEqual([]);
    h.wait(0.3);
    expect(h.advances()).toEqual([1]);
  });

  it('sounds the other hand once, when the note is pressed', () => {
    const h = harness(piece([[0, 4, 64], [4, 4, 65], [8, 1, 67]], [[0, 4, 48], [4, 4, 50], [8, 1, 52]]));
    h.down(64);
    expect({ played: [...h.played], advances: h.advances() }).toEqual({ played: [48], advances: [] });
    h.wait(1);
    h.up(64);
    h.down(64);
    expect(h.played).toEqual([48]);
    h.wait(2.1);
    h.up(64);
    expect(h.advances()).toEqual([1]);
    expect(h.played).toEqual([48]);
    h.s.skip();
    expect(h.played).toEqual([48, 50]);
    h.down(67);
    expect(h.played).toEqual([48, 50, 52]);
    h.s.skip();
    expect(h.played).toEqual([48, 50, 52]);
  });

  it.each([
    { firstPress: 60, verdict: 'perfect', playedMidi: undefined },
    { firstPress: 65, verdict: 'wrong', playedMidi: 65 },
  ])('keeps the first try when a note let go early is replayed ($verdict pitch)', ({ firstPress, verdict, playedMidi }) => {
    const h = harness(longThenNext());
    if (firstPress !== 60) {
      h.down(firstPress);
      h.up(firstPress);
    }
    h.down(60);
    h.wait(1);
    h.up(60);
    h.wait(0.5);
    h.down(60);
    h.wait(2.1);
    h.up(60);
    expect(h.advances()).toEqual([1]);
    expect(h.hits().map((x) => x.replay)).toEqual([false, true]);
    expect({ hits: h.s.stats.hits, bestStreak: h.s.stats.bestStreak }).toEqual({ hits: 1, bestStreak: 1 });
    const first = h.results().n0;
    expect({ hold: first.hold, verdict: first.verdict, playedMidi: first.playedMidi }).toEqual({ hold: 'short', verdict, playedMidi });
  });

  it('asks again only for the chord note let go early, and restarts the hold', () => {
    const h = harness(piece([[0, 4, 60], [0, 4, 64], [0, 4, 67], [4, 1, 72]]));
    h.down(60, 64, 67);
    h.wait(0.5);
    h.up(64);
    expect(h.holds().map((x) => [x.noteId, x.verdict])).toEqual([['n1', 'short']]);
    expect(h.upcoming()).toEqual([64]);
    h.wait(2.5);
    expect(h.advances()).toEqual([]);
    h.down(64);
    h.wait(1.8);
    expect(h.advances()).toEqual([]);
    h.wait(0.3);
    expect(h.advances()).toEqual([1]);
    h.up(60, 64, 67);
    expect(h.holds()).toHaveLength(1);
    const r = h.results();
    expect([r.n0.hold, r.n1.hold, r.n2.hold]).toEqual(['ok', 'short', 'ok']);
  });

  it.each(['skip', 'stop'] as const)('gives a note no hold result on %s while it is held', (action) => {
    const h = harness(piece([[0, 4, 60], [4, 4, 62], [8, 1, 64]]));
    h.down(60);
    h.wait(2.1);
    h.up(60);
    h.down(62);
    h.wait(1.7);
    expect(h.advances()).toEqual([1]);
    if (action === 'skip') {
      h.s.skip();
      expect(h.advances()).toEqual([1, 2]);
      h.up(62);
      expect(h.holds()).toEqual([]);
    }
    const r = h.results();
    expect([r.n0.hold, r.n1.hold, r.n1.verdict]).toEqual(['ok', undefined, 'perfect']);
  });

  it.each([
    { other: 'a held bass', beats: 4 },
    { other: 'a note too short to check', beats: 0.5 },
  ])('replays a chord note let go early without asking again for $other', ({ beats }) => {
    const h = harness(piece([[0, 1, 64], [1, 1, 65]], [[0, beats, 48]]), { hands: 'both' });
    h.down(48, 64);
    h.wait(0.1);
    h.up(48, 64);
    h.wait(0.3);
    h.down(64);
    h.wait(0.6);
    expect(h.advances()).toEqual([1]);
    expect(h.upcoming()).toEqual([65]);
  });

  it('judges a chord note pressed twice before the chord is down on the second press', () => {
    const h = harness(piece([[0, 1, 64], [1, 1, 65]], [[0, 4, 48]]), { hands: 'both' });
    h.down(48);
    h.wait(0.3);
    h.up(48);
    h.down(62);
    h.up(62);
    h.wait(0.3);
    const again = h.now();
    h.down(48);
    h.wait(0.5);
    h.down(64);
    h.wait(1.6);
    h.up(48, 64);
    expect(h.advances()).toEqual([1]);
    const bass = h.results().n0;
    expect({ playedTime: bass.playedTime, hold: bass.hold, verdict: bass.verdict, playedMidi: bass.playedMidi }).toEqual({
      playedTime: again,
      hold: 'ok',
      verdict: 'perfect',
      playedMidi: undefined,
    });
  });

  it('asks again for a chord note lifted before the chord is down', () => {
    const h = harness(piece([[0, 4, 60], [0, 4, 64], [4, 1, 72]]));
    h.down(60);
    h.wait(0.03);
    h.up(60);
    expect(h.upcoming()).toEqual([60, 64]);
    h.wait(0.03);
    h.down(64);
    expect(h.upcoming()).toEqual([60]);
    h.wait(2.5);
    expect(h.advances()).toEqual([]);
    h.down(60);
    h.wait(2.1);
    expect(h.advances()).toEqual([1]);
  });

  it('gives no mark and no verdict to a bass note still sounding when skip is pressed', () => {
    const h = harness(piece([[0, 1, 64], [1, 1, 65], [2, 1, 67]], [[0, 4, 48]]), { hands: 'both' });
    h.down(48, 64);
    h.wait(0.6);
    expect(h.advances()).toEqual([1]);
    h.up(64);
    h.s.skip();
    h.up(48);
    expect(h.holds()).toEqual([]);
    const r = h.results();
    expect([r.n0.hold, r.n1.hold]).toEqual([undefined, 'ok']);
  });

  it('holds the music for the seconds written across a tempo change', () => {
    const tempoMap = [
      { beat: 0, bpm: 120 },
      { beat: 2, bpm: 60 },
    ];
    const h = harness({ ...longThenNext(), tempoMap });
    h.down(60);
    h.wait(2.8);
    expect(h.advances()).toEqual([]);
    h.wait(0.3);
    expect(h.advances()).toEqual([1]);
    h.up(60);
    expect(h.holds()).toEqual([]);
  });

  it('marks the next note wrong after an unrelated key during a hold', () => {
    const h = harness(longThenNext());
    h.down(60);
    h.wait(0.8);
    h.down(55);
    expect(h.wrongs()).toBe(1);
    h.up(55);
    h.wait(1.3);
    h.down(62);
    const next = h.results().n1;
    expect({ verdict: next.verdict, playedMidi: next.playedMidi }).toEqual({ verdict: 'wrong', playedMidi: 55 });
  });

  it.each([
    { pedalUpAfter: 1, advances: [], upcoming: [60], marks: ['short'], hold: 'short' },
    { pedalUpAfter: 2.5, advances: [1], upcoming: [62], marks: [], hold: 'ok' },
  ])('counts a released key as held until the pedal comes up ($pedalUpAfter s)', ({ pedalUpAfter, advances, upcoming, marks, hold }) => {
    const h = harness(longThenNext());
    h.down(60);
    h.pedal(true);
    h.up(60);
    h.wait(pedalUpAfter);
    h.pedal(false);
    expect({ advances: h.advances(), upcoming: h.upcoming(), marks: h.holds().map((x) => x.verdict) }).toEqual({ advances, upcoming, marks });
    expect(h.results().n0.hold).toBe(hold);
  });

  it('honours a pedal that was already down when the take started', () => {
    const h = harness(longThenNext(), {}, { pedalDown: true });
    h.down(60);
    h.up(60);
    h.wait(2.1);
    expect({ advances: h.advances(), marks: h.holds() }).toEqual({ advances: [1], marks: [] });
    expect(h.results().n0.hold).toBe('ok');
  });

  it.each([
    { where: 'towards the next note', written: [[0, 4, 60], [4, 1, 62]] as Written[] },
    { where: 'to the end of the last note', written: [[0, 4, 60]] as Written[] },
  ])('moves the view with the hold $where', ({ written }) => {
    const h = harness(piece(written));
    h.down(60);
    h.wait(1);
    expect(h.viewBeat()).toBeCloseTo(2, 1);
  });

  it('moves on when a note the hand cannot keep holding is let go early', () => {
    const h = harness(piece([[0, 4, 60], [3.5, 1, 80]]));
    h.down(60);
    h.wait(0.3);
    h.up(60);
    expect({ advances: h.advances(), marks: h.holds() }).toEqual({ advances: [1], marks: [] });
    expect(h.results().n0.hold).toBe('ok');
  });

  it('counts the first note of the next loop pass pressed early', () => {
    const h = harness(piece([[0, 4, 62], [4, 4, 60]]), { loop: true });
    h.down(62);
    h.wait(2.1);
    h.up(62);
    h.down(60);
    h.wait(0.8);
    h.down(62);
    h.wait(1.3);
    expect(h.advances()).toEqual([1, 0]);
    expect(h.hits().map((x) => x.noteId)).toEqual(['n0', 'n1', 'n0']);
    expect({ upcoming: h.upcoming(), wrongs: h.wrongs() }).toEqual({ upcoming: [], wrongs: 0 });
    h.wait(2.1);
    expect(h.advances()).toEqual([1, 0, 1]);
  });
});
