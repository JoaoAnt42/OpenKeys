import { useState } from 'react';
import { canRetry, createGame, nextPlayer, ranking, retryTurn, type Game } from '../../core/versus';
import type { PracticeMode } from '../../core/types';
import { pct } from './ResultsPanel';

interface Props {
  game: Game | 'setup';
  mode: PracticeMode;
  starting: boolean;
  onGame: (game: Game) => void;
  onStartTurn: () => void;
  onClose: () => void;
}

export function VersusDialog({ game, ...props }: Props) {
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Versus">
      <div className="modal" style={{ maxWidth: 520 }}>
        {game === 'setup' ? (
          <Setup {...props} />
        ) : game.status === 'ready' ? (
          <Ready key={game.turn} game={game} {...props} />
        ) : game.status === 'turnDone' ? (
          <TurnDone key={game.turn} game={game} {...props} />
        ) : (
          <Ranking game={game} {...props} />
        )}
      </div>
    </div>
  );
}

type ViewProps = Omit<Props, 'game'> & { game: Game };

function validNames(names: string[]): boolean {
  try {
    createGame(names);
    return true;
  } catch {
    return false;
  }
}

function QuitButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn" onClick={onClick}>
      Quit game
    </button>
  );
}

function Setup({ onGame, onClose }: Omit<Props, 'game'>) {
  const [names, setNames] = useState(['', '']);
  const valid = validNames(names);
  return (
    <form
      className="col"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onGame(createGame(names));
      }}
    >
      <h2>Versus</h2>
      {names.map((name, i) => (
        <label key={i} className="field">
          Player {i + 1}
          <input type="text" value={name} autoFocus={i === 0} autoComplete="off" onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
        </label>
      ))}
      <div className="row">
        <button type="submit" className="btn primary" disabled={!valid}>
          Start game
        </button>
        <button type="button" className="btn" onClick={() => setNames([...names, ''])}>
          Add player
        </button>
        <QuitButton onClick={onClose} />
      </div>
    </form>
  );
}

function Ready({ game, starting, onStartTurn, onClose }: ViewProps) {
  return (
    <>
      <h2>{game.names[game.turn]}'s turn</h2>
      <div className="row">
        <button className="btn primary" onClick={onStartTurn} disabled={starting} autoFocus>
          Start turn
        </button>
        <QuitButton onClick={onClose} />
      </div>
    </>
  );
}

function TurnDone({ game, onGame, onClose }: ViewProps) {
  const { result } = game.turns[game.turn];
  const retry = canRetry(game);
  const last = game.turn === game.names.length - 1;
  return (
    <>
      <h2>{game.names[game.turn]}</h2>
      {result?.completed ? (
        <p>
          <span className="big-number">{pct(result.accuracy)}</span> <span className="muted">Notes</span>
        </p>
      ) : (
        <p>Unfinished</p>
      )}
      <div className="row">
        {retry && (
          <button key="retry" className="btn primary" onClick={() => onGame(retryTurn(game))} autoFocus>
            Try again
          </button>
        )}
        <button key="next" className={`btn${retry ? '' : ' primary'}`} onClick={() => onGame(nextPlayer(game))} autoFocus={!retry}>
          {last ? 'See ranking' : 'Next player'}
        </button>
        <QuitButton onClick={onClose} />
      </div>
    </>
  );
}

function Ranking({ game, mode, onClose }: ViewProps) {
  const wait = mode === 'wait';
  return (
    <>
      <h2>Ranking</h2>
      <table className="table">
        <thead>
          <tr>
            <th>Place</th>
            <th>Name</th>
            <th>Notes</th>
            <th>{wait ? 'Time' : 'Timing'}</th>
          </tr>
        </thead>
        <tbody>
          {ranking(game).map((row) => (
            <tr key={row.name}>
              <td>{row.place}</td>
              <td>{row.name}</td>
              {row.finished ? (
                <>
                  <td>{pct(row.notesPct / 100)}</td>
                  <td>{wait ? `${row.tieBreak.toFixed(1)} s` : pct(row.tieBreak / 100)}</td>
                </>
              ) : (
                <td colSpan={2}>Unfinished</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 'var(--space-xl)' }}>
        <button className="btn primary" onClick={onClose} autoFocus>
          Done
        </button>
      </div>
    </>
  );
}
