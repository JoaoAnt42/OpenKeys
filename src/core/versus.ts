import type { TakeResult } from './judge/types';

export type GameStatus = 'ready' | 'turnDone' | 'over';

export interface Turn {
  result: TakeResult | null;
  tries: number;
}

export interface Game {
  names: string[];
  turn: number;
  status: GameStatus;
  turns: Turn[];
}

export interface Standing {
  place: number | null;
  name: string;
  finished: boolean;
  notesPct: number;
  tieBreak: number;
}

function expectStatus(game: Game, status: GameStatus): void {
  if (game.status !== status) throw new Error(`expected a game in ${status}, got ${game.status}`);
}

function isFinished(result: TakeResult | null): boolean {
  return result?.completed === true;
}

export function createGame(names: string[]): Game {
  const trimmed = names.map((name) => name.trim());
  if (trimmed.length < 2) throw new Error('a game needs at least two names');
  if (trimmed.includes('')) throw new Error('names must not be empty');
  if (new Set(trimmed).size !== trimmed.length) throw new Error('names must be different');
  return { names: trimmed, turn: 0, status: 'ready', turns: trimmed.map(() => ({ result: null, tries: 0 })) };
}

export function recordTurn(game: Game, result: TakeResult | null): Game {
  expectStatus(game, 'ready');
  const turns = game.turns.map((turn, i) => (i === game.turn ? { result, tries: turn.tries + 1 } : turn));
  return { ...game, status: 'turnDone', turns };
}

export function canRetry(game: Game): boolean {
  const { result, tries } = game.turns[game.turn];
  return game.status === 'turnDone' && tries === 1 && !isFinished(result);
}

export function retryTurn(game: Game): Game {
  if (!canRetry(game)) throw new Error('this turn cannot be retried');
  return { ...game, status: 'ready' };
}

export function nextPlayer(game: Game): Game {
  expectStatus(game, 'turnDone');
  if (game.turn === game.names.length - 1) return { ...game, status: 'over' };
  return { ...game, turn: game.turn + 1, status: 'ready' };
}

export function ranking(game: Game): Standing[] {
  expectStatus(game, 'over');
  const rows = game.turns.map(({ result }, i) => ({
    name: game.names[i],
    finished: isFinished(result),
    notesPct: result ? Math.round(result.accuracy * 100) : 0,
    tieBreak: !result ? 0 : result.mode === 'playalong' ? Math.round(result.timing * 100) : Math.round(result.playedSec * 10) / 10,
    lowerWins: result?.mode !== 'playalong',
  }));
  const compare = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    b.notesPct - a.notesPct || (a.lowerWins ? a.tieBreak - b.tieBreak : b.tieBreak - a.tieBreak);
  const finished = rows.filter((row) => row.finished).sort(compare);
  const unfinished = rows.filter((row) => !row.finished);
  return [...finished, ...unfinished].map((row) => {
    const { lowerWins: _, ...standing } = row;
    return { place: row.finished ? finished.findIndex((other) => compare(other, row) === 0) + 1 : null, ...standing };
  });
}
