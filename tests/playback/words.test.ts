import { describe, expect, it } from 'vitest';
import { songById } from '../../src/core/content/songs';
import { Player, type PlayerConfig, type TickSource } from '../../src/core/playback/player';
import { RecordingSink } from '../../src/core/playback/sink';
import { phrasesOf, speechRate } from '../../src/core/playback/words';
import { builtInScore } from '../../src/core/progress/library';
import type { Score } from '../../src/core/types';

const LINES = [
  'Beautiful yellow butterflies everywhere.',
  'Wonderful little children celebrating.',
  'Seventeen musicians performing together.',
  'Everybody remembering yesterday\'s adventure.',
];

function sungScore(): Score {
  return {
    id: 'sung',
    title: 'sung',
    source: 'json',
    tempoMap: [{ beat: 0, bpm: 60 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: LINES.map((_, index) => ({ index, startBeat: index * 4, lengthBeats: 4 })),
    notes: LINES.flatMap((line) => line.split(' ')).map((text, i) => ({
      id: `n${i}`,
      midi: 60,
      startBeat: i,
      durationBeats: 1,
      measure: Math.floor(i / 4),
      hand: 'R' as const,
      lyric: { text, syllabic: 'single' as const },
    })),
  };
}

function spoken(config: Partial<PlayerConfig>, fromBeat: number, forSeconds: number) {
  let t = 10;
  const cbs = new Set<() => void>();
  const ticks: TickSource = {
    onTick(cb) {
      cbs.add(cb);
      return () => cbs.delete(cb);
    },
  };
  const sink = new RecordingSink();
  const p = new Player(() => t, ticks, sink, sink);
  p.setScore(sungScore());
  p.configure({ countInBars: 0, ...config });
  const heard: { text: string; time: number; seconds: number }[] = [];
  p.phrase.on((phrase) => heard.push(phrase));
  const start = p.start(fromBeat);
  while (t < start + forSeconds) {
    t += 0.025;
    for (const cb of [...cbs]) cb();
  }
  p.stop();
  const round = (seconds: number) => Math.round(seconds * 1000) / 1000;
  return heard.map(({ text, time, seconds }) => ({ text, at: round(time - start), seconds: round(seconds) }));
}

describe('speaking the words', () => {
  it('slows down with the tempo and speaks only the phrases that start in the range, on every pass', () => {
    const written = spoken({ tempoFactor: 1.25 }, 0, 1)[0];
    const slower = spoken({ tempoFactor: 1 }, 0, 1)[0];
    const looped = spoken({ loop: { startBeat: 2, endBeat: 10 } }, 2, 15);
    const midway = spoken({}, 6, 11);

    expect({ written, slower, looped, midway }).toEqual({
      written: { text: LINES[0], at: 0, seconds: 3.2 },
      slower: { text: LINES[0], at: 0, seconds: 4 },
      looped: [
        { text: LINES[1], at: 2, seconds: 4 },
        { text: LINES[2], at: 6, seconds: 2 },
        { text: LINES[1], at: 10, seconds: 4 },
        { text: LINES[2], at: 14, seconds: 2 },
      ],
      midway: [
        { text: LINES[2], at: 2, seconds: 4 },
        { text: LINES[3], at: 6, seconds: 4 },
      ],
    });

    const faster = speechRate(written.text, written.seconds);
    const gentler = speechRate(slower.text, slower.seconds);
    expect(faster).toBeLessThan(2);
    expect(gentler).toBeGreaterThan(0.5);
    expect(gentler).toBeLessThan(faster);
  });

  it('keeps the real hyphens of a word and joins its syllables', () => {
    const textOf = (id: string) => phrasesOf(builtInScore(songById(id)!, 'easy')).map((phrase) => phrase.text).join(' ');
    const french = textOf('aucLair');
    const english = textOf('oldMacDonald');

    for (const word of ['prête-moi', 'ouvre-moi', 'Pierrot']) expect(french).toContain(word);
    for (const word of ['E-I-E-I-O', 'MacDonald']) expect(english).toContain(word);
  });
});
