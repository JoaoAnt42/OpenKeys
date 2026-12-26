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
  const open = docked ? sidebarOpen : navOpen;
  const over = !docked && navOpen;
  useDismiss(ref, over, () => set({ navOpen: false }));

  useEffect(() => {
    const close = () => set({ navOpen: false });
    close();
    return close;
  }, [wide, set]);

  if (immersive && !navOpen) return null;

  const groups = GROUPS.map((g) => ({ ...g, list: pieces[g.key].filter((p) => matchesQuery(p, query)) })).filter((g) => g.list.length);
  const isOpenPiece = (p: SidebarPiece) => p.id === scoreId || p.variants.some((v) => v.id === scoreId);
  const toggle = () => (docked ? updateSettings({ sidebarOpen: !open }) : set({ navOpen: !open }));
  const toggleLabel = open ? 'Close sidebar' : 'Open sidebar';

  return (
    <aside ref={ref} className={`sidebar${open ? '' : ' rail'}${over ? ' over' : ''}`} aria-label="Sidebar">
      <div className="sidebar-top">
        {open && <div className="brand">OpenKeys</div>}
        <button className="icon-btn" onClick={toggle} aria-expanded={open} aria-label={toggleLabel} title={toggleLabel}>
          <Icon name={open ? 'chevron-left' : 'menu'} />
        </button>
      </div>
      <AddMusic compact={!open} />
      {open && (
        <>
          <div className="sidebar-search">
            <Icon name="search" size={18} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pieces" aria-label="Search pieces" />
          </div>
          <div className="sidebar-scroll">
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
