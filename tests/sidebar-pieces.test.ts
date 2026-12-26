// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Score } from '../src/core/types';
import { OpenKeysDB, getDb, setDb } from '../src/core/progress/db';
import { BUILT_IN_SONGS } from '../src/core/content/songs';
import { builtInEntries, builtInScore, deleteImportedScore, importedEntries, saveImportedScore, sidebarPieces, type LibraryEntry, type Variant } from '../src/core/progress/library';
import { recordTake } from '../src/core/progress/progress';
import { summarizeTake } from '../src/core/judge/scoring';
import { piece, type Written } from './synth';

const MELODY: Written[] = [72, 74, 76, 77, 79, 81].map((midi, beat) => [beat, 1, midi]);
const BASS: Written[] = [[0, 4, 36], [0, 4, 40], [0, 4, 43], [0, 4, 48], [4, 2, 43]];

const song = (id: string): Score => ({ ...piece(MELODY, BASS), id, title: id, tempoMap: [{ beat: 0, bpm: 120 }] });

const builtIn = (songId: string, variant: Variant) => builtInScore(BUILT_IN_SONGS.find((s) => s.id === songId)!, variant);

const oldVersion = (id: string, suffix: string): Score => ({ ...song(id), id: `${id}${suffix}` });

async function practise(score: Score, startedAt: number): Promise<void> {
  const results = score.notes.map((n) => ({ noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: 'perfect' as const, offsetMs: 0, confidence: 1 }));
  const take = summarizeTake(score, results, [], { scoreId: score.id, mode: 'playalong', hands: 'both', tempoFactor: 1, source: 'virtual', startedAt, durationSec: 60, timingJudged: true });
  await recordTake(score, take);
}

const ids = (pieces: LibraryEntry[]) => pieces.map((p) => p.id);

const byId = (entries: LibraryEntry[]) => [...entries].sort((a, b) => a.id.localeCompare(b.id));

async function makeUnreadable(table: 'sessions' | 'scores'): Promise<void> {
  const { name } = getDb();
  getDb().close();
  const db = new OpenKeysDB(name);
  db.use({
    stack: 'dbcore',
    create: (core) => ({
      ...core,
      table: (tableName) => {
        const real = core.table(tableName);
        const fail = () => Promise.reject(new Error('unreadable'));
        return tableName === table ? { ...real, get: fail, getMany: fail, query: fail, openCursor: fail, count: fail } : real;
      },
    }),
  });
  setDb(db);
  await expect(db.table(table).toArray()).rejects.toThrow('unreadable');
}

describe('pieces of the sidebar', () => {
  beforeEach(() => setDb(new OpenKeysDB('test-' + Math.random())));

  it('AC3 AC4 lists the 5 songs practised last on any version, newest first, each once, without drills or deleted pieces', async () => {
    await saveImportedScore(song('mine'));
    await saveImportedScore(song('deleted'));
    await practise(builtIn('ode', 'full'), 9000);
    await practise(builtIn('mary', 'R'), 1000);
    await practise(builtIn('twinkle', 'easy'), 2000);
    await practise(builtIn('ode', 'easy'), 3000);
    await practise(oldVersion('mine', '~L2'), 4000);
    await practise(builtIn('frere', 'easy'), 5000);
    await practise(builtIn('aucLair', 'R'), 6000);
    await practise(song('drill-sight-1-7'), 10000);
    await practise(song('deleted'), 11000);
    await deleteImportedScore('deleted');

    const { recent } = await sidebarPieces();

    expect(ids(recent)).toEqual(['builtin-ode-full', 'builtin-aucLair-easy', 'builtin-frere-easy', 'mine', 'builtin-twinkle-full']);
    for (const listed of recent) expect(listed).not.toHaveProperty('openId');
  });

  it('AC3 AC4 groups every imported and built-in piece as the library lists it, whatever version was practised', async () => {
    await saveImportedScore(song('kept'));
    await practise(oldVersion('kept', '~L3'), 1000);
    await practise(builtIn('twinkle', 'easy'), 2000);

    const groups = await sidebarPieces();

    expect(byId(groups.mine)).toEqual(byId(await importedEntries()));
    expect(byId(groups.builtIn)).toEqual(byId(builtInEntries()));
  });

  it('leaves only Recent empty when the history cannot be read', async () => {
    await saveImportedScore(song('mine'));
    await practise(builtIn('mary', 'easy'), 1000);
    await makeUnreadable('sessions');

    const groups = await sidebarPieces();

    expect(groups.recent).toEqual([]);
    expect(ids(groups.mine)).toEqual(['mine']);
    expect(byId(groups.builtIn)).toEqual(byId(builtInEntries()));
  });

  it('leaves only My music empty when the imported pieces cannot be read', async () => {
    await saveImportedScore(song('mine'));
    await practise(builtIn('mary', 'easy'), 1000);
    await practise(song('mine'), 2000);
    await makeUnreadable('scores');

    const groups = await sidebarPieces();

    expect(groups.mine).toEqual([]);
    expect(ids(groups.recent)).toEqual(['builtin-mary-easy']);
    expect(byId(groups.builtIn)).toEqual(byId(builtInEntries()));
  });
});
