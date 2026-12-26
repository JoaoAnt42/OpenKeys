import { lazy, Suspense, useRef, useState } from 'react';
import { useApp } from '../store';
import { pickFiles } from '../importer';
import { useDismiss } from '../hooks';
import { Icon } from '../components/Icon';

const LinkImport = import.meta.env.DEV ? lazy(() => import('../linkImport/LinkImport')) : null;

export function AddMusic({ compact }: { compact: boolean }) {
  const go = useApp((s) => s.go);
  const set = useApp((s) => s.set);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useDismiss(ref, open, (press) => {
    setOpen(false);
    if (!press) buttonRef.current?.focus();
  });

  const choose = (act: () => void) => () => {
    setOpen(false);
    act();
  };
  const importFile = () => {
    set({ navOpen: false });
    pickFiles();
  };

  return (
    <div className="add-music" ref={ref}>
      <button ref={buttonRef} className={compact ? 'icon-btn soft' : 'btn'} onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Add music" title="Add music">
        <Icon name="plus" size={18} />
        {!compact && 'Add music'}
      </button>
      {open && (
        <div className="add-menu">
          <button className="btn ghost" onClick={choose(importFile)}>
            Import a file
          </button>
          <button className="btn ghost" onClick={choose(() => go('editor'))}>
            Write or paste ABC
          </button>
          {LinkImport && (
            <Suspense fallback={null}>
              <LinkImport />
            </Suspense>
          )}
        </div>
      )}
    </div>
  );
}
