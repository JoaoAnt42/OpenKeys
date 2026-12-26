import type { HoldFault, PracticeReason, ScoreParts, TakeResult } from '../../core/judge/types';
import type { Score } from '../../core/types';
import { VERDICT_STYLE } from './live';
import { Icon } from '../components/Icon';
import { useEscape } from '../hooks';

interface Props {
  score: Score;
  result: TakeResult;
  micMode: boolean;
  onClose: () => void;
  onRetry: () => void;
  onPractise: (startMeasure: number, endMeasure: number, tempo: number) => void;
  onReplay?: () => void;
  onChooseSong: () => void;
}

/** Bar accuracy as design-system feedback colours: green = solid, red = needs work, greys between. */
export function heatColor(acc: number): { background: string; color: string } {
  if (acc >= 0.95) return { background: 'var(--ok-green)', color: 'var(--ok-white)' };
  if (acc >= 0.85) return { background: 'var(--ok-green-bright)', color: 'var(--ok-white)' };
  if (acc >= 0.7) return { background: 'var(--ok-hairline)', color: 'var(--ok-ink)' };
  if (acc >= 0.5) return { background: 'var(--ok-accent-pink-soft)', color: 'var(--ok-ink)' };
  return { background: 'var(--ok-red)', color: 'var(--ok-white)' };
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
const wholePct = (x: number) => `${Math.floor(x * 100 + 1e-9)}%`;

const PARTS: [keyof ScoreParts, string][] = [
  ['notes', 'Notes'],
  ['rhythm', 'Rhythm'],
  ['transitions', 'Transitions'],
  ['dynamics', 'Dynamics'],
  ['holds', 'Held'],
];

const PRACTICE_REASON: Record<PracticeReason, string> = {
  stopped: 'stopped before the end',
  mode: "this mode doesn't count for your best",
  part: 'not the whole piece',
  slow: 'slower than written',
};

export function ResultsPanel({ score, result, micMode, onClose, onRetry, onPractise, onReplay, onChooseSong }: Props) {
  const measureNo = (i: number) => score.measures[i]?.number ?? i + 1;
  const counts = new Map<string, number>();
  for (const r of result.notes) counts.set(r.verdict, (counts.get(r.verdict) ?? 0) + 1);
  const headline =
    result.score >= 90 ? 'Excellent' : result.score >= 80 ? 'Well played' : result.score >= 60 ? 'Good progress' : 'Slow it down and try again';
  const heldAs = (verdict: HoldFault) => result.notes.filter((r) => r.hold === verdict).length;
  const letGoEarly = heldAs('short');
  const heldTooLong = heldAs('long');
  useEscape(true, onClose);
  return (
    <div className="card results" role="dialog" aria-label="Take results">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>{headline}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close results">
          <Icon name="x" />
        </button>
      </div>
      <div style={{ margin: '16px 0' }}>
        <div className="big-number">{result.score} / 100</div>
        {result.practice.length > 0 && <div className="muted small">Practice: {result.practice.map((r) => PRACTICE_REASON[r]).join(', ')}</div>}
      </div>
      <div className="row" style={{ gap: '12px 28px', marginBottom: 16 }}>
        {PARTS.map(([part, label]) => {
          const value = result.parts[part];
          if (value === null) return null;
          return <Stat key={part} label={part === 'dynamics' && micMode ? `${label} (approx.)` : label} value={wholePct(value)} />;
        })}
        <Stat label="Best streak" value={String(result.longestStreak)} />
        <Stat label="Tempo" value={pct(result.tempoFactor)} />
      </div>
      <div className="row small" style={{ gap: 14, marginBottom: 12 }}>
        {(['perfect', 'good', 'ok', 'early', 'late', 'wrong', 'missed', 'uncertain'] as const)
          .filter((v) => counts.get(v))
          .map((v) => (
            <span key={v} className="pill">
              <Icon name={VERDICT_STYLE[v].icon} size={14} style={{ color: VERDICT_STYLE[v].color }} /> {VERDICT_STYLE[v].label} {counts.get(v)}
            </span>
          ))}
        {result.extraCount > 0 && <span className="pill"><Icon name={VERDICT_STYLE.extra.icon} size={14} style={{ color: VERDICT_STYLE.extra.color }} /> Extra {result.extraCount}</span>}
        {letGoEarly > 0 && <span className="pill"><Icon name="chevron-up" size={14} style={{ color: 'var(--warn)' }} /> Let go early {letGoEarly}</span>}
        {heldTooLong > 0 && <span className="pill"><Icon name="timer" size={14} style={{ color: 'var(--warn)' }} /> Held too long {heldTooLong}</span>}
        {result.hesitations > 0 && (
          <span className="pill">
            <Icon name="clock" size={14} style={{ color: 'var(--warn)' }} /> {result.hesitations} hesitation{result.hesitations === 1 ? '' : 's'}
          </span>
        )}
      </div>
      {result.uncertainCount > 0 && (
        <div className="notice info small" style={{ marginBottom: 12 }}>
          {result.uncertainCount} note{result.uncertainCount === 1 ? ' was' : 's were'} too unclear to judge through the microphone and did not count against you.
        </div>
      )}
      {result.coaching.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <h3>Tips</h3>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {result.coaching.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      <h3>Bar by bar</h3>
      <div className="heatmap" style={{ marginBottom: 14 }}>
        {score.measures.map((m) => {
          const acc = result.measureAccuracy.get(m.index);
          return (
            <button
              key={m.index}
              className="cell"
              style={acc === undefined ? { background: 'var(--bg-3)', color: 'var(--fg-3)' } : heatColor(acc)}
              title={acc === undefined ? `Bar ${measureNo(m.index)}: not played` : `Bar ${measureNo(m.index)}: ${pct(acc)}`}
              onClick={() => onPractise(m.index, m.index, Math.min(result.tempoFactor, 0.8))}
            >
              {measureNo(m.index)}
            </button>
          );
        })}
      </div>
      {result.troubleSpots.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <h3>Trouble spots</h3>
          <div className="col">
            {result.troubleSpots.map((t) => (
              <div key={`${t.startMeasure}-${t.endMeasure}`} className="row">
                <span className="grow">
                  <b>{t.startMeasure === t.endMeasure ? `Bar ${measureNo(t.startMeasure)}` : `Bars ${measureNo(t.startMeasure)}–${measureNo(t.endMeasure)}`}</b>
                  <span className="muted">
                    {' '}
                    · {pct(t.accuracy)} · {t.reason}
                  </span>
                </span>
                <button className="btn small" onClick={() => onPractise(t.startMeasure, t.endMeasure, t.suggestedTempo)}>
                  Practise this at {pct(t.suggestedTempo)}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="row results-actions">
        <button className="btn primary" onClick={onRetry}>
          Try again
        </button>
        {onReplay && (
          <button className="btn" onClick={onReplay}>
            Replay my take
          </button>
        )}
        <button className="btn" onClick={onChooseSong}>
          Choose another song
        </button>
        <button className="btn close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="figure">{value}</div>
      <div className="muted small">{label}</div>
    </div>
  );
}
