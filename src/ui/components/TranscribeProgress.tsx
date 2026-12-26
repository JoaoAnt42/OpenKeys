import { useApp } from '../store';
import { useBlockingLayer } from '../hooks';

export function TranscribeProgress() {
  const transcribing = useApp((s) => s.transcribing);
  useBlockingLayer(!!transcribing);
  if (!transcribing) return null;
  const { name, progress, cancel } = transcribing;
  const title = progress === null ? 'Downloading the audio' : 'Working out the notes';
  const percent = progress === null ? null : Math.round(progress * 100);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal">
        <h2>{title}</h2>
        {percent !== null && (
          <>
            <p className="muted">{name}</p>
            <div className="progress" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <div style={{ width: `${percent}%` }} />
            </div>
          </>
        )}
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={cancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
