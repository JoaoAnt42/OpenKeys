import { useApp } from '../store';

export function TranscribeProgress() {
  const transcribing = useApp((s) => s.transcribing);
  if (!transcribing) return null;
  const percent = Math.round(transcribing.progress * 100);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Working out the notes">
      <div className="modal">
        <h2>Working out the notes</h2>
        <p className="muted">{transcribing.name}</p>
        <div className="progress" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <div style={{ width: `${percent}%` }} />
        </div>
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={transcribing.cancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
