import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { builtInEntries, importedEntries, loadScore, deleteImportedScore, matchesQuery, type LibraryEntry } from '../../core/progress/library';
import { bestScores, measureMastery } from '../../core/progress/progress';
import { serializeScore } from '../../core/score/json';
import { useApp } from '../store';
import { pickFiles, downloadText } from '../importer';
import { heatColor } from '../practice/ResultsPanel';
import { openById } from '../learn/open';
import { Icon } from '../components/Icon';

type Filter = 'all' | 'built-in' | 'imported';
type Sort = 'difficulty' | 'title' | 'recent';

const LEVELS = Array.from({ length: 10 }, (_, i) => i + 1);

const LinkImport = import.meta.env.DEV ? lazy(() => import('../linkImport/LinkImport')) : null;

export function Library() {
  const go = useApp((s) => s.go);
  const set = useApp((s) => s.set);
  const pendingImport = useApp((s) => s.pendingImport);
  const openLevels = useApp((s) => s.openLevels);
  const [imported, setImported] = useState<LibraryEntry[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('difficulty');
  const [mastery, setMastery] = useState<Map<string, Map<number, number>>>(new Map());
  const [best, setBest] = useState<Map<string, number> | null>(null);
  const builtIns = useMemo(() => builtInEntries(), []);

  const refresh = () => void importedEntries().then(setImported).catch(() => setImported([]));
  useEffect(refresh, [pendingImport]);
  useEffect(() => void bestScores().then(setBest), []);

  const all = useMemo(() => [...imported, ...builtIns], [imported, builtIns]);
  useEffect(() => {
    void (async () => {
      const m = new Map<string, Map<number, number>>();
      for (const e of all) {
        m.set(e.id, await measureMastery(e.id));
      }
      setMastery(m);
    })();
  }, [all]);

  const list = all
    .filter((e) => filter === 'all' || (filter === 'built-in') === e.builtIn)
    .filter((e) => matchesQuery(e, query))
    .sort((a, b) => (sort === 'difficulty' ? a.rating - b.rating : sort === 'title' ? a.title.localeCompare(b.title) : (b.lastPlayedAt ?? b.addedAt ?? 0) - (a.lastPlayedAt ?? a.addedAt ?? 0)));

  const mine = list.filter((e) => !e.builtIn);
  const searching = query !== '';
  const levels = (filter === 'imported' ? [] : LEVELS)
    .map((level) => ({ level, songs: list.filter((e) => e.builtIn && e.difficulty === level) }))
    .filter(({ songs }) => !searching || songs.length > 0);
  const toggle = (level: number) => set({ openLevels: openLevels.includes(level) ? openLevels.filter((l) => l !== level) : [...openLevels, level] });

  const card = (e: LibraryEntry) => (
    <div className="card" key={e.id}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div>
          <h3 style={{ marginBottom: 2 }}>{e.title}</h3>
          <div className="muted small">{e.composer}</div>
        </div>
        {!e.builtIn && (
          <span className="small" style={{ whiteSpace: 'nowrap' }} title="Difficulty (1–10)">
            {e.difficulty}/10
          </span>
        )}
      </div>
      {e.blurb && <p className="small muted" style={{ margin: '8px 0' }}>{e.blurb}</p>}
      {e.fullLicense && <p className="small muted" style={{ margin: '8px 0' }}>{e.fullLicense}</p>}
      <MasteryStrip measures={e.measures} mastery={mastery.get(e.id)} />
      {best && <div className="small" style={{ marginTop: 8 }}>{best.has(e.id) ? `Best: ${best.get(e.id)}` : 'No best score yet'}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={() => void openById(e.id)}>
          Practise
        </button>
        {!e.builtIn && (
          <>
            <button
              className="btn small"
              onClick={async () => {
                const s = await loadScore(e.id);
                if (s) set({ pendingImport: s });
              }}
            >
              Edit
            </button>
            <button
              className="btn small"
              onClick={async () => {
                const s = await loadScore(e.id);
                if (s) downloadText(`${s.title.replace(/[^\w\- ]+/g, '')}.openkeys.json`, serializeScore(s));
              }}
            >
              Export
            </button>
            <button
              className="btn small ghost"
              onClick={async () => {
                if (!confirm(`Remove “${e.title}” and its progress from your library?`)) return;
                await deleteImportedScore(e.id);
                refresh();
              }}
            >
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="page">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Library</h1>
        <div className="row">
          <button className="btn primary" onClick={pickFiles}>
            Import a file
          </button>
          {LinkImport && (
            <Suspense fallback={null}>
              <LinkImport />
            </Suspense>
          )}
          <button className="btn" onClick={() => go('editor')}>
            Paste or write ABC
          </button>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 16 }}>
        Drop MusicXML, MIDI, ABC, .openkeys.json or audio files anywhere on this page. In MuseScore, use File, Export, MusicXML.
      </p>
      <div className="row" style={{ marginBottom: 16 }}>
        <input type="search" placeholder="Search title or composer" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" style={{ minWidth: 240 }} />
        <div className="seg" aria-label="Filter">
          {(['all', 'built-in', 'imported'] as const).map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f === 'built-in' ? 'Built-in' : 'My imports'}
            </button>
          ))}
        </div>
        <label className="row small">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="difficulty">Easiest first</option>
            <option value="title">Title</option>
            <option value="recent">Recently played</option>
          </select>
        </label>
      </div>
      {mine.length > 0 && (
        <section style={{ marginBottom: 'var(--space-xxl)' }}>
          <h2>My imports</h2>
          <div className="grid">{mine.map(card)}</div>
        </section>
      )}
      {levels.map(({ level, songs }) => {
        const open = songs.length > 0 && (searching || openLevels.includes(level));
        return (
          <div className="level" key={level}>
            <h2>
              <button aria-expanded={open} disabled={searching || songs.length === 0} onClick={() => toggle(level)}>
                <span>Level {level}</span>
                <span className="muted grow">{songs.length === 0 ? 'No songs yet' : songs.length === 1 ? '1 song' : `${songs.length} songs`}</span>
                {!searching && songs.length > 0 && <Icon name="chevron-down" size={24} />}
              </button>
            </h2>
            {open && (
              <div className="grid" role="group" aria-label={`Level ${level}`}>
                {songs.map(card)}
              </div>
            )}
          </div>
        );
      })}
      {list.length === 0 && <p className="muted">Nothing matches. Try clearing the search.</p>}
    </div>
  );
}

export function MasteryStrip({ measures, mastery }: { measures: number; mastery?: Map<number, number> }) {
  if (!mastery || mastery.size === 0) return <div className="small muted">Not practised yet</div>;
  const n = Math.min(measures, 64);
  return (
    <div style={{ display: 'flex', gap: 1, height: 10 }} aria-label="Mastery by bar" title="Mastery by bar">
      {Array.from({ length: n }, (_, i) => {
        const v = mastery.get(i);
        return <div key={i} style={{ flex: 1, background: v === undefined ? 'var(--bg-3)' : heatColor(v).background }} />;
      })}
    </div>
  );
}
