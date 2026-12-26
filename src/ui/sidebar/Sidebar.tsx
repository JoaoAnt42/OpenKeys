import { useEffect, useRef, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import { matchesQuery, sidebarPieces, type SidebarPiece } from '../../core/progress/library';
import { useApp } from '../store';
import { DOCKED_SIDEBAR, useDismiss, useMedia } from '../hooks';
import { openById } from '../learn/open';
import { Icon } from '../components/Icon';
import { AddMusic } from './AddMusic';

type Pieces = Awaited<ReturnType<typeof sidebarPieces>>;

const GROUPS = [
  { key: 'recent', label: 'Recent' },
  { key: 'mine', label: 'My music' },
  { key: 'builtIn', label: 'Built-in' },
] as const;

function usePieces(shown: boolean): Pieces | null {
  const [pieces, setPieces] = useState<Pieces | null>(null);
  useEffect(() => {
    if (!shown) return;
    const subscription = liveQuery(sidebarPieces).subscribe(setPieces);
    return () => subscription.unsubscribe();
  }, [shown]);
  return pieces;
}

export function Sidebar({ immersive, children }: { immersive: boolean; children: ReactNode }) {
  const wide = useMedia(DOCKED_SIDEBAR);
  const docked = wide && !immersive;
  const sidebarOpen = useApp((s) => s.settings.sidebarOpen);
  const updateSettings = useApp((s) => s.updateSettings);
  const navOpen = useApp((s) => s.navOpen);
  const set = useApp((s) => s.set);
  const go = useApp((s) => s.go);
  const scoreId = useApp((s) => s.score?.id);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closedByPress = useRef(false);
  const open = docked ? sidebarOpen : navOpen;
  const over = !docked && navOpen;
  const pieces = usePieces(open);
  useDismiss(ref, over, (press) => {
    if ((press?.target as Element | undefined)?.closest('.nav-handle')) return;
    closedByPress.current = !!press;
    set({ navOpen: false });
  });

  useEffect(() => {
    if (!over) return;
    closedByPress.current = false;
    // Focusing the search on touch would bring up the on-screen keyboard.
    (window.matchMedia('(pointer: coarse)').matches ? toggleRef : searchRef).current?.focus();
    return () => {
      const onAChoice = !!document.activeElement?.closest('nav');
      if (!closedByPress.current && !onAChoice) (document.querySelector<HTMLElement>('.nav-handle') ?? toggleRef.current)?.focus();
    };
  }, [over]);

  useEffect(() => {
    const close = () => set({ navOpen: false });
    close();
    return close;
  }, [wide, set]);

  if (immersive && !navOpen) return null;

  const groups = GROUPS.map((g) => ({ ...g, list: (pieces?.[g.key] ?? []).filter((p) => matchesQuery(p, query)) })).filter((g) => g.list.length);
  const isOpenPiece = (p: SidebarPiece) => p.id === scoreId || p.variants.some((v) => v.id === scoreId);
  const toggle = () => (docked ? updateSettings({ sidebarOpen: !open }) : set({ navOpen: !open }));
  const toggleLabel = open ? 'Close sidebar' : 'Open sidebar';

  return (
    <aside ref={ref} className={`sidebar${open ? '' : ' rail'}${over ? ' over' : ''}`} aria-label="Sidebar" tabIndex={-1}>
      <div className="sidebar-top">
        {open && <div className="brand">OpenKeys</div>}
        <button ref={toggleRef} className="icon-btn" onClick={toggle} aria-expanded={open} aria-label={toggleLabel} title={toggleLabel}>
          <Icon name={open ? 'chevron-left' : 'menu'} />
        </button>
      </div>
      <AddMusic compact={!open} />
      {open && (
        <>
          <div className="sidebar-search">
            <Icon name="search" size={18} />
            <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pieces" aria-label="Search pieces" />
          </div>
          <div className="sidebar-scroll">
            <div className="sidebar-pieces">
              <nav aria-label="Pieces">
                {groups.map((g) => (
                  <div className="sidebar-group" role="group" aria-label={g.label} key={g.key}>
                    <div className="sidebar-heading" aria-hidden="true">
                      {g.label}
                    </div>
                    {g.list.map((p) => (
                      <button key={p.id} title={p.title} aria-current={isOpenPiece(p) ? 'true' : undefined} onClick={() => (isOpenPiece(p) ? go('practice') : void openById(p.openId))}>
                        <span>{p.title}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </nav>
              {pieces && !groups.length && <p className="sidebar-none">Nothing matches. Try clearing the search.</p>}
            </div>
            <nav className="sidebar-screens" aria-label="Main">
              {children}
            </nav>
            <a href="https://github.com/PaulJoshi/OpenKeys" target="_blank" rel="noreferrer" aria-label="OpenKeys on GitHub" title="Free and open source, MIT licensed">
              <Icon name="github" size={18} />
              <span>GitHub</span>
            </a>
          </div>
        </>
      )}
    </aside>
  );
}
