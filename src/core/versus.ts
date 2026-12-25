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

export function createGame(_names: string[]): Game {
  throw new Error('not implemented');
}

export function recordTurn(_game: Game, _result: TakeResult | null): Game {
  throw new Error('not implemented');
}

export function canRetry(_game: Game): boolean {
  throw new Error('not implemented');
}

export function retryTurn(_game: Game): Game {
  throw new Error('not implemented');
}

export function nextPlayer(_game: Game): Game {
  throw new Error('not implemented');
}

export function ranking(_game: Game): Standing[] {
  throw new Error('not implemented');
}
