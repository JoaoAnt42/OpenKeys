import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { builtInEntries, importedEntries, loadScore, loadImport, deleteImportedScore, type LibraryEntry } from '../../core/progress/library';
import { bestScores, measureMastery } from '../../core/progress/progress';
import { serializeScore } from '../../core/score/json';
import { useApp } from '../store';
import { pickFiles, downloadText } from '../importer';
import { heatColor } from '../practice/ResultsPanel';
import { openPractice } from '../learn/open';

type Filter = 'all' | 'built-in' | 'imported';
type Sort = 'difficulty' | 'title' | 'recent';

const LinkImport = import.meta.env.DEV ? lazy(() => import('../linkImport/LinkImport')) : null;

export function Library() {
  const go = useApp((s) => s.go);
  const toast = useApp((s) => s.toast);
  const set = useApp((s) => s.set);
  const pendingImport = useApp((s) => s.pendingImport);
  const [imported, setImported] = useState<LibraryEntry[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('difficulty');
  const [maxDiff, setMaxDiff] = useState(10);
  const [mastery, setMastery] = useState<Map<string, Map<number, number>>>(new Map());
  const [best, setBest] = useState<Map<string, number>>(new Map());
  const builtIns = useMemo(() => builtInEntries(), []);

  const refresh = () => void importedEntries().then(setImported).catch(() => setImported([]));
  useEffect(refresh, [pendingImport]);
  useEffect(() => void bestScores().then(setBest), []);

  const all = useMemo(() => [...imported, ...builtIns], [imported, builtIns]);
  useEffect(() => {
    void (async () => {
      const m = new Map<string, Map<number, number>>();
      for (const e of all) {
        const merged = new Map<number, number>();
        for (const { id } of e.variants) for (const [k, v] of await measureMastery(id)) merged.set(k, Math.max(merged.get(k) ?? 0, v));
        if (merged.size) m.set(e.id, merged);
      }
      setMastery(m);
    })();
  }, [all]);

  const list = all
    .filter((e) => filter === 'all' || (filter === 'built-in') === e.builtIn)
    .filter((e) => e.difficulty <= maxDiff)
    .filter((e) => !query || `${e.title} ${e.composer ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (sort === 'difficulty' ? a.difficulty - b.difficulty || a.maxDifficulty - b.maxDifficulty : sort === 'title' ? a.title.localeCompare(b.title) : (b.lastPlayedAt ?? b.addedAt ?? 0) - (a.lastPlayedAt ?? a.addedAt ?? 0)));

  const open = async (id: string) => {
    const s = await loadScore(id);
    if (!s) return toast('Could not open that piece.', 'bad');
    openPractice(s);
  };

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
        Drop MusicXML, MIDI, ABC, OpenKeys or audio files anywhere on this page. In MuseScore, use File, Export, MusicXML.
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
        <label className="row small">
          Max difficulty {maxDiff}
          <input type="range" min={1} max={10} value={maxDiff} onChange={(e) => setMaxDiff(Number(e.target.value))} />
        </label>
      </div>
      <div className="grid">
        {list.map((e) => (
          <div className="card" key={e.id}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <div>
                <h3 style={{ marginBottom: 2 }}>{e.title}</h3>
                <div className="muted small">{e.composer}</div>
              </div>
              <span className="small" style={{ whiteSpace: 'nowrap' }} title={e.variants.length > 1 ? 'Difficulty of the easiest and hardest arrangement (1–10)' : 'Difficulty (1–10)'}>
                {e.maxDifficulty !== e.difficulty ? `${e.difficulty}–${e.maxDifficulty}` : e.difficulty}/10
              </span>
            </div>
            {e.blurb && <p className="small muted" style={{ margin: '8px 0' }}>{e.blurb}</p>}
            <MasteryStrip measures={e.measures} mastery={mastery.get(e.id)} />
            <BestScores variants={e.variants} best={best} />
            <div className="row" style={{ marginTop: 10 }}>
              {e.variants.map((v) => (
                <button key={v.id} className="btn small" onClick={() => void open(v.id)} title={`Difficulty ${v.difficulty}/10`}>
                  {v.label}
                </button>
              ))}
              {!e.builtIn && (
                <>
                  <button
                    className="btn small"
                    onClick={async () => {
                      const s = await loadImport(e.id);
                      if (s) set({ pendingImport: s });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    className="btn small"
                    onClick={async () => {
                      const s = await loadImport(e.id);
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
            {e.notesMoved && <p className="small muted" style={{ margin: '8px 0 0' }}>Level 1 moves some notes to fit 5 keys.</p>}
          </div>
        ))}
      </div>
      {list.length === 0 && <p className="muted">Nothing matches. Try clearing the search.</p>}
    </div>
  );
}

function BestScores({ variants, best }: { variants: LibraryEntry['variants']; best: Map<string, number> }) {
  const scored = variants.filter((v) => best.has(v.id));
  if (!scored.length) return null;
  return <div className="small" style={{ marginTop: 8 }}>Best: {scored.map((v) => `${v.label} ${best.get(v.id)}`).join(' · ')}</div>;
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
