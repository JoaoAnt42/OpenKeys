// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Score } from '../src/core/types';
import { OpenKeysDB, getDb, setDb } from '../src/core/progress/db';
import { BUILT_IN_SONGS } from '../src/core/content/songs';
import * as library from '../src/core/progress/library';
import { builtInEntries, builtInScore, deleteImportedScore, importedEntries, loadScore, saveImportedScore, type LibraryEntry, type Variant } from '../src/core/progress/library';
import { recordTake } from '../src/core/progress/progress';
import { estimateDifficulty } from '../src/core/score/difficulty';
import { deriveLevels } from '../src/core/score/levels';
import { summarizeTake } from '../src/core/judge/scoring';
import { piece, type Written } from './synth';

type SidebarPiece = LibraryEntry & { openId: string };
type Groups = { recent: SidebarPiece[]; mine: SidebarPiece[]; builtIn: SidebarPiece[] };

const lib = library as unknown as { sidebarPieces?: () => Promise<Groups> };

async function sidebarPieces(): Promise<Groups> {
  expect(typeof lib.sidebarPieces).toBe('function');
  return lib.sidebarPieces!();
}

const MELODY: Written[] = [72, 74, 76, 77, 79, 81].map((midi, beat) => [beat, 1, midi]);
const EDITED_MELODY: Written[] = [72, 74, 76, 77, 79, 77].map((midi, beat) => [beat, 1, midi]);
const BASS: Written[] = [[0, 4, 36], [0, 4, 40], [0, 4, 43], [0, 4, 48], [4, 2, 43]];

const song = (id: string, melody = MELODY): Score => ({ ...piece(melody, BASS), id, title: id, tempoMap: [{ beat: 0, bpm: 120 }] });

const builtIn = (songId: string, variant: Variant) => builtInScore(BUILT_IN_SONGS.find((s) => s.id === songId)!, variant);

const level = async (id: string) => (await loadScore(id))!;

async function practise(score: Score, startedAt: number): Promise<void> {
  const results = score.notes.map((n) => ({ noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: 'perfect' as const, offsetMs: 0, confidence: 1 }));
  const take = summarizeTake(score, results, [], { scoreId: score.id, mode: 'playalong', hands: 'both', tempoFactor: 1, source: 'virtual', startedAt, durationSec: 60, timingJudged: true });
  await recordTake(score, take);
}

const opens = (pieces: SidebarPiece[]) => pieces.map((p) => [p.id, p.openId]);

const byId = <T extends LibraryEntry>(entries: T[]) => [...entries].sort((a, b) => a.id.localeCompare(b.id));

const entriesOf = (pieces: SidebarPiece[]) => byId(pieces).map(({ openId: _openId, ...entry }) => entry);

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

  it('AC2 lists the 5 pieces practised last, newest first, each once, without drills or deleted pieces', async () => {
    await saveImportedScore(song('mine'));
    await saveImportedScore(song('deleted'));
    await practise(builtIn('ode', 'full'), 9000);
    await practise(builtIn('mary', 'R'), 1000);
    await practise(builtIn('twinkle', 'easy'), 2000);
    await practise(builtIn('ode', 'easy'), 3000);
    await practise(await level('mine~L2'), 4000);
    await practise(builtIn('frere', 'easy'), 5000);
    await practise(builtIn('aucLair', 'R'), 6000);
    await practise(song('drill-sight-1-7'), 10000);
    await practise(await level('deleted'), 11000);
    await deleteImportedScore('deleted');

    const { recent } = await sidebarPieces();

    expect(opens(recent)).toEqual([
      ['builtin-ode-easy', 'builtin-ode-full'],
      ['builtin-aucLair-easy', 'builtin-aucLair-R'],
      ['builtin-frere-easy', 'builtin-frere-easy'],
      ['mine', 'mine~L2'],
      ['builtin-twinkle-easy', 'builtin-twinkle-easy'],
    ]);
  });

  it('AC2 groups every imported and built-in piece, opening the last practised arrangement that still exists or the easiest', async () => {
    await saveImportedScore(song('kept'));
    await saveImportedScore(song('dropped'));
    await practise(await level('kept~L3'), 1000);
    await practise(await level('kept~L2'), 2000);
    await practise(await level('dropped~L2'), 3000);
    await saveImportedScore(song('kept', EDITED_MELODY));
    await saveImportedScore(song('dropped', EDITED_MELODY));
    await practise(builtIn('twinkle', 'full'), 5000);
    await practise(builtIn('twinkle', 'easy'), 4000);

    const groups = await sidebarPieces();

    expect(entriesOf(groups.mine)).toEqual(byId(await importedEntries()));
    expect(opens(byId(groups.mine))).toEqual([
      ['dropped', 'dropped~L1'],
      ['kept', 'kept~L3'],
    ]);
    expect(entriesOf(groups.builtIn)).toEqual(byId(builtInEntries()));
    const openIds = new Map(opens(groups.builtIn) as [string, string][]);
    expect(openIds.get('builtin-twinkle-easy')).toBe('builtin-twinkle-full');
    expect(openIds.get('builtin-mary-easy')).toBe('builtin-mary-R');
  });

  it('lists the new arrangements after a score is changed straight in the database', async () => {
    await saveImportedScore(song('mine'));
    const before = (await sidebarPieces()).mine[0].variants;
    const changed = { ...piece(MELODY), id: 'mine', title: 'mine' };
    await getDb().scores.update('mine', { score: changed });

    const after = (await sidebarPieces()).mine[0].variants;

    expect(after).not.toEqual(before);
    expect(after).toEqual(deriveLevels(changed).map((s) => ({ id: s.id, label: s.variant, difficulty: estimateDifficulty(s).level })));
  });

  it('AC2 leaves only Recent empty when the history cannot be read', async () => {
    await saveImportedScore(song('mine'));
    await practise(builtIn('mary', 'easy'), 1000);
    await makeUnreadable('sessions');

    const groups = await sidebarPieces();

    expect(groups.recent).toEqual([]);
    expect(opens(groups.mine)).toEqual([['mine', 'mine~L1']]);
    expect(entriesOf(groups.builtIn)).toEqual(byId(builtInEntries()));
  });

  it('AC2 leaves only My music empty when the imported pieces cannot be read', async () => {
    await saveImportedScore(song('mine'));
    await practise(builtIn('mary', 'easy'), 1000);
    await practise(await level('mine'), 2000);
    await makeUnreadable('scores');

    const groups = await sidebarPieces();

    expect(groups.mine).toEqual([]);
    expect(opens(groups.recent)).toEqual([['builtin-mary-easy', 'builtin-mary-easy']]);
    expect(entriesOf(groups.builtIn)).toEqual(byId(builtInEntries()));
  });
});
