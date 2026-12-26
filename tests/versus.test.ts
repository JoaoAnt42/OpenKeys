import { describe, expect, it } from 'vitest';
import { canRetry, createGame, nextPlayer, ranking, recordTurn, retryTurn } from '../src/core/versus';
import type { TakeResult } from '../src/core/judge/types';

function take(over: Partial<TakeResult>): TakeResult {
  return {
    scoreId: 'piece',
    mode: 'wait',
    hands: 'R',
    tempoFactor: 1,
    source: 'midi',
    startedAt: 0,
    durationSec: 60,
    completed: true,
    playedSec: 30,
    notes: [],
    extras: [],
    accuracy: 1,
    timing: 1,
    dynamics: null,
    hold: null,
    score: 100,
    parts: { notes: 1, rhythm: null, transitions: null, dynamics: null, holds: null },
    hesitations: 0,
    practice: [],
    measureAccuracy: new Map(),
    troubleSpots: [],
    coaching: [],
    uncertainCount: 0,
    wrongCount: 0,
    missedCount: 0,
    extraCount: 0,
    longestStreak: 0,
    ...over,
  };
}

function playAll(names: string[], results: (TakeResult | null)[]) {
  return results.reduce((game, result) => nextPlayer(recordTurn(game, result)), createGame(names));
}

describe('versus game', () => {
  it('needs at least two different, non-empty names, ignoring surrounding spaces', () => {
    expect(createGame([' Ana ', 'Bo'])).toMatchObject({ names: ['Ana', 'Bo'], turn: 0, status: 'ready' });
    for (const names of [[], ['Ana'], ['Ana', ''], ['Ana', '   '], ['Ana', 'Ana'], ['Ana', ' Ana ']]) {
      expect(() => createGame(names), JSON.stringify(names)).toThrow();
    }
  });

  it('breaks a Notes tie in Wait with the shorter playing time', () => {
    const game = playAll(
      ['Ana', 'Bo', 'Cy'],
      [
        take({ accuracy: 0.901, playedSec: 15.3, durationSec: 20 }),
        take({ accuracy: 0.899, playedSec: 15.2, durationSec: 90 }),
        take({ accuracy: 0.95, playedSec: 40 }),
      ],
    );
    expect(ranking(game)).toEqual([
      { place: 1, name: 'Cy', finished: true, notesPct: 95, tieBreak: 40 },
      { place: 2, name: 'Bo', finished: true, notesPct: 90, tieBreak: 15.2 },
      { place: 3, name: 'Ana', finished: true, notesPct: 90, tieBreak: 15.3 },
    ]);
  });

  it('breaks a Notes tie in Play along with the higher Timing score', () => {
    const game = playAll(
      ['Ana', 'Bo'],
      [
        take({ mode: 'playalong', accuracy: 0.901, timing: 0.7, playedSec: 10 }),
        take({ mode: 'playalong', accuracy: 0.899, timing: 0.8, playedSec: 20 }),
      ],
    );
    expect(ranking(game)).toEqual([
      { place: 1, name: 'Bo', finished: true, notesPct: 90, tieBreak: 80 },
      { place: 2, name: 'Ana', finished: true, notesPct: 90, tieBreak: 70 },
    ]);
  });

  it.each([
    ['wait', { playedSec: 12.04 }, { playedSec: 11.96 }],
    ['playalong', { timing: 0.801 }, { timing: 0.799 }],
  ])('shares first place in %s when the shown score and tie-break match', (mode, first, second) => {
    const game = playAll(['Ana', 'Bo', 'Cy'], [take({ mode, accuracy: 0.901, ...first }), take({ mode, accuracy: 0.899, ...second }), take({ mode, accuracy: 0.5 })]);
    expect(ranking(game).map((row) => row.place)).toEqual([1, 1, 3]);
  });

  it('treats a turn with no judged note as unfinished', () => {
    const game = playAll(['Ana', 'Bo'], [null, take({ accuracy: 0.1 })]);
    expect(ranking(game)).toMatchObject([
      { place: 1, name: 'Bo', finished: true },
      { place: null, name: 'Ana', finished: false },
    ]);
  });

  it('lets each player retry an unfinished turn once, replacing the first try', () => {
    const stopped = take({ accuracy: 0.99, completed: false });
    const start = createGame(['Ana', 'Bo']);

    let game = recordTurn(start, stopped);
    expect(start.status).toBe('ready');
    expect(game.status).toBe('turnDone');
    expect(canRetry(game)).toBe(true);
    game = retryTurn(game);
    expect(game).toMatchObject({ turn: 0, status: 'ready' });
    game = recordTurn(game, take({ accuracy: 0.8 }));
    expect(canRetry(game)).toBe(false);

    game = nextPlayer(game);
    expect(game).toMatchObject({ turn: 1, status: 'ready' });
    game = recordTurn(game, stopped);
    expect(canRetry(game)).toBe(true);
    game = recordTurn(retryTurn(game), stopped);
    expect(canRetry(game)).toBe(false);

    game = nextPlayer(game);
    expect(game.status).toBe('over');
    expect(ranking(game)).toMatchObject([
      { place: 1, name: 'Ana', finished: true, notesPct: 80 },
      { place: null, name: 'Bo', finished: false },
    ]);
  });

  it('has no winner when every turn is unfinished', () => {
    const game = playAll(['Ana', 'Bo'], [null, take({ completed: false })]);
    expect(ranking(game).map((row) => row.place)).toEqual([null, null]);
  });
});
