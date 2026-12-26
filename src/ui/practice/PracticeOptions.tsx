import { useRef, type ReactNode } from 'react';
import { useDismiss } from '../hooks';
import { Icon } from '../components/Icon';

export function PracticeOptions({ open, onOpen, onClose, children }: { open: boolean; onOpen: () => void; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, onClose);

  return (
    <>
      <button className="icon-btn soft" onClick={onOpen} aria-label="Options" title="Options" aria-haspopup="dialog" aria-expanded={open}>
        <Icon name="sliders-horizontal" size={18} />
      </button>
      {open && (
        <div className="modal-back" ref={ref} role="dialog" aria-modal="true" aria-label="Options" onClick={(e) => e.target === e.currentTarget && onClose()}>
          <div className="modal col options">
            <div className="row">
              <h2 className="grow">Options</h2>
              <button className="icon-btn soft" onClick={onClose} aria-label="Close" title="Close" autoFocus>
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="row">{children}</div>
          </div>
        </div>
      )}
    </>
  );
}
