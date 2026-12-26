import { useEffect, useState, type FormEvent } from 'react';
import { refuseWhileBusy } from '../importer';
import { importLink } from './importLink';
import { videoId } from './link';

export default function LinkImport() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        Paste a YouTube link
      </button>
      {open && <LinkDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function LinkDialog({ onClose }: { onClose: () => void }) {
  const [link, setLink] = useState('');
  const [wrong, setWrong] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const id = videoId(link);
    if (!id) return setWrong(true);
    if (refuseWhileBusy(true)) return;
    onClose();
    void importLink(id);
  };

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Paste a YouTube link">
      <form className="modal col" style={{ maxWidth: 520 }} onSubmit={send}>
        <h2 style={{ margin: 0 }}>Paste a YouTube link</h2>
        <label className="field" style={{ gap: 'var(--space-md)' }}>
          YouTube link
          <input
            type="text"
            inputMode="url"
            autoFocus
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setWrong(false);
            }}
            aria-invalid={wrong}
            aria-describedby={wrong ? 'link-error' : undefined}
          />
        </label>
        {wrong && (
          <div className="notice bad small" id="link-error" role="alert">
            That is not a link to one YouTube video.
          </div>
        )}
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn primary" type="submit">
            Import
          </button>
          <button className="btn" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
