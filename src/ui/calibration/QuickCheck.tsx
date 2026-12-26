import { SoundCheck } from './SoundCheck';
import { useBlockingLayer } from '../hooks';

/**
 * The sound check on its own: offered for a new microphone, when the room got noisier or when many
 * notes were unclear.
 */
export function QuickCheck({ onClose }: { onClose: () => void }) {
  useBlockingLayer();
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Sound check">
      <div className="modal">
        <h2>Sound check</h2>
        <SoundCheck onDone={onClose} />
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
