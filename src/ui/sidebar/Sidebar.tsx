import { useEffect, useRef, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import { builtInEntries, matchesQuery, sidebarPieces, type SidebarPiece } from '../../core/progress/library';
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

const beforeTheFirstRead = (): Pieces => ({ recent: [], mine: [], builtIn: builtInEntries().map((e) => ({ ...e, openId: e.variants[0].id })) });

function usePieces(): Pieces {
  const [pieces, setPieces] = useState(beforeTheFirstRead);
  useEffect(() => {
    const subscription = liveQuery(sidebarPieces).subscribe(setPieces);
    return () => subscription.unsubscribe();
  }, []);
  return pieces;
}

export function Sidebar({ immersive, children }: { immersive: boolean; children: ReactNode }) {
  const wide = useMedia(DOCKED_SIDEBAR);
  const docked = wide && !immersive;
  const sidebarOpen = useApp((s) => s.settings.sidebarOpen);
  const updateSettings = useApp((s) => s.updateSettings);
  const navOpen = useApp((s) => s.navOpen);
  const set = useApp((s) => s.set);
  const scoreId = useApp((s) => s.score?.id);
  const pieces = usePieces();
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closedByPress = useRef(false);
  const open = docked ? sidebarOpen : navOpen;
  const over = !docked && navOpen;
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

  const groups = GROUPS.map((g) => ({ ...g, list: pieces[g.key].filter((p) => matchesQuery(p, query)) })).filter((g) => g.list.length);
  const isOpenPiece = (p: SidebarPiece) => p.id === scoreId || p.variants.some((v) => v.id === scoreId);
  const toggle = () => (docked ? updateSettings({ sidebarOpen: !open }) : set({ navOpen: !open }));
  const overRail = over && !immersive;
  const toggleLabel = open && !overRail ? 'Close sidebar' : 'Open sidebar';
  const brand = <div className="brand">OpenKeys</div>;

  return (
    <aside ref={ref} className={`sidebar${open ? '' : ' rail'}${over ? ' over' : ''}`} aria-label="Sidebar">
      <div className="sidebar-top">
        {open && !overRail && brand}
        <button ref={toggleRef} className="icon-btn" onClick={toggle} aria-expanded={open} aria-label={toggleLabel} title={toggleLabel}>
          <Icon name={open && !overRail ? 'chevron-left' : 'menu'} />
        </button>
        {overRail && (
          <>
            {brand}
            <button className="icon-btn" onClick={toggle} aria-expanded="true" aria-label="Close sidebar" title="Close sidebar">
              <Icon name="chevron-left" />
            </button>
          </>
        )}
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
                      <button key={p.id} title={p.title} aria-current={isOpenPiece(p) ? 'true' : undefined} onClick={() => void openById(p.openId)}>
                        <span>{p.title}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </nav>
              {!groups.length && <p className="sidebar-none">Nothing matches. Try clearing the search.</p>}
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
