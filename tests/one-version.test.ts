// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Score } from '../src/core/types';
import { OpenKeysDB, setDb, getDb, type StoredScore } from '../src/core/progress/db';
import { BUILT_IN_SONGS } from '../src/core/content/songs';
import { builtInEntries, builtInScore, builtInVariants, deleteImportedScore, importedEntries, loadScore, saveImportedScore } from '../src/core/progress/library';
import { importBackup, recordTake } from '../src/core/progress/progress';
import { estimateDifficulty } from '../src/core/score/difficulty';
import { summarizeTake } from '../src/core/judge/scoring';
import { reviewRow } from './helpers';
import { piece, type Written } from './synth';

const MELODY: Written[] = [72, 74, 76, 77, 79, 81].map((midi, beat) => [beat, 1, midi]);
const BASS: Written[] = [[0, 4, 36], [0, 4, 40], [0, 4, 43], [0, 4, 48], [4, 2, 43]];
const OLD_SUFFIXES = ['~L1', '~L2', '~L3', '~L4', '~L5'];

function song({ id = 'midi-song', title = 'Song', melody = MELODY, left = BASS } = {}): Score {
  return { ...piece(melody, left), id, title, tempoMap: [{ beat: 0, bpm: 120 }] };
}

const splitTune = () =>
  song({ id: 'split', melody: [[0, 1, 64], [1, 1, 62], [2, 1, 60], [4, 1, 57], [5, 1, 60], [6, 1, 65], [7, 1, 67]], left: [[3, 1, 55]] });

const olderRow = (score: Score): StoredScore => ({ id: score.id, title: score.title, builtIn: 0, addedAt: 1000, lastPlayedAt: 1000, difficulty: 3, score });

const statsRow = (scoreId: string) => ({ scoreId, measure: 0, attempts: 3, mastery: 0.8, lastAccuracy: 0.9, updatedAt: 1000 });

const backupOf = (...scores: StoredScore[]) => JSON.stringify({ format: 'openkeys-backup', scores });

async function load(id: string): Promise<Score> {
  const score = await loadScore(id);
  expect(score, id).not.toBeNull();
  return score!;
}

async function practiseMissingFirstBar(score: Score): Promise<void> {
  const results = score.notes.map((n) => ({ noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: n.measure === 0 ? ('wrong' as const) : ('perfect' as const), offsetMs: 0, confidence: 1 }));
  const take = summarizeTake(score, results, [], { scoreId: score.id, mode: 'playalong', hands: 'both', tempoFactor: 1, source: 'virtual', startedAt: Date.now(), durationSec: 60, timingJudged: true });
  await recordTake(score, take);
}

describe('one version of each song', () => {
  beforeEach(() => setDb(new OpenKeysDB('test-' + Math.random())));
  afterEach(() => vi.restoreAllMocks());

  it('AC3 AC4 AC7 lists each built-in song as its full version, or its two-hand one when it has none', () => {
    const entries = builtInEntries();

    const listed = entries.map((e) => [e.id, e.difficulty, e.measures]);

    expect(listed).toEqual(
      BUILT_IN_SONGS.map((s) => {
        const opening = builtInScore(s, builtInVariants(s).at(-1)!);
        return [opening.id, estimateDifficulty(opening).level, opening.measures.length];
      }),
    );
    expect(listed).toEqual(expect.arrayContaining([['builtin-ode-full', 4, 16], ['builtin-mary-easy', 1, 8], ['builtin-musetteD-full', 7, 40]]));
    for (const entry of entries) {
      for (const gone of ['variants', 'maxDifficulty', 'pieceId']) expect(entry, entry.id).not.toHaveProperty(gone);
    }
  });

  it('AC8 labels the versions only lessons open, and not the one the song opens', async () => {
    const ids = ['builtin-ode-R', 'builtin-ode-easy', 'builtin-ode-full', 'builtin-mary-R', 'builtin-mary-easy'];

    const loaded = await Promise.all(ids.map(load));

    expect(loaded.map((s) => [s.id, s.variant])).toEqual([
      ['builtin-ode-R', 'Right hand'],
      ['builtin-ode-easy', 'Easy (both hands)'],
      ['builtin-ode-full', undefined],
      ['builtin-mary-R', 'Right hand'],
      ['builtin-mary-easy', undefined],
    ]);
  });

  it('AC2 loads an imported piece as it was saved, also a tune split across hands that never sound together', async () => {
    for (const score of [song(), splitTune()]) {
      await saveImportedScore(score);

      expect(await loadScore(score.id), score.id).toEqual(score);
    }
  });

  it('AC2 lists an imported piece once, under its own id, with the level of its notes and not the one saved on its row', async () => {
    await getDb().scores.put({ ...olderRow(song()), difficulty: 10 });

    const { level, rating } = estimateDifficulty(song());
    expect(await importedEntries()).toEqual([{ id: 'midi-song', title: 'Song', builtIn: false, difficulty: level, rating, addedAt: 1000, lastPlayedAt: 1000, measures: 2 }]);
  });

  it('AC2 lists an edited import with the level of its new notes', async () => {
    const levels = [];
    const harder = song({ melody: Array.from({ length: 64 }, (_, i): Written => [i / 8, 1 / 8, 60 + ((i * 7) % 24)]) });
    for (const score of [song(), harder]) {
      await saveImportedScore(score);
      levels.push((await importedEntries())[0].difficulty);
    }

    expect(levels).toEqual([estimateDifficulty(song()).level, estimateDifficulty(harder).level]);
    expect(levels[1]).toBeGreaterThan(levels[0]);
  });

  it('AC9 opens the id of an old level as the whole piece', async () => {
    await saveImportedScore(song());

    for (const suffix of OLD_SUFFIXES) expect(await loadScore(`midi-song${suffix}`), suffix).toEqual(song());
  });

  it('AC2 AC9 saves takes under the piece, titled without a level', async () => {
    await saveImportedScore(song());
    vi.spyOn(Date, 'now').mockReturnValue(5000);

    await practiseMissingFirstBar(await load('midi-song'));
    await practiseMissingFirstBar(await load('midi-song~L3'));

    expect((await getDb().sessions.toArray()).map((s) => [s.scoreId, s.scoreTitle])).toEqual([['midi-song', 'Song'], ['midi-song', 'Song']]);
    expect((await importedEntries()).map((e) => [e.id, e.lastPlayedAt])).toEqual([['midi-song', 5000]]);
  });

  it('AC10 removes the progress and reviews saved on every old level when the piece is deleted', async () => {
    await saveImportedScore(song());
    await saveImportedScore(song({ id: 'midi-song-2', title: 'Other' }));
    for (const id of [...OLD_SUFFIXES.map((suffix) => `midi-song${suffix}`), 'midi-song', 'midi-song-2~L2', 'midi-song-2']) {
      await getDb().measureStats.put(statsRow(id));
      await getDb().table('reviews').put(reviewRow(id));
    }

    await deleteImportedScore('midi-song');

    expect((await getDb().measureStats.toArray()).map((s) => s.scoreId)).toEqual(['midi-song-2', 'midi-song-2~L2']);
    expect((await getDb().table('reviews').toArray()).map((r) => r.scoreId)).toEqual(['midi-song-2', 'midi-song-2~L2']);
  });

  it('AC9 AC10 opens a stored piece whose own id looks like an old level id, and keeps it when the other piece is deleted', async () => {
    const lookalike = song({ id: 'song~L2', title: 'Lookalike' });
    await saveImportedScore(song({ id: 'song', left: [] }));
    await saveImportedScore(lookalike);

    expect(await loadScore('song~L2')).toEqual(lookalike);

    await deleteImportedScore('song');

    expect((await getDb().scores.toArray()).map((r) => r.id)).toEqual(['song~L2']);
    expect(await loadScore('song~L2')).toEqual(lookalike);
  });

  it('AC2 lists the other pieces when a restored row is incomplete', async () => {
    const { measures: _measures, ...unmeasured } = song({ id: 'no-measures' });
    const sound = song({ id: 'sound' });
    await saveImportedScore(sound);
    await importBackup(
      backupOf(
        { ...olderRow(song({ id: 'no-measures' })), score: unmeasured as Score },
        { ...olderRow(song({ id: 'no-score' })), score: undefined as unknown as Score },
        { ...olderRow(song({ id: 'no-tempo' })), score: { ...song({ id: 'no-tempo' }), tempoMap: undefined } as unknown as Score },
        { ...olderRow(song({ id: 'no-key' })), score: { ...song({ id: 'no-key' }), keySignatures: undefined } as unknown as Score },
        { ...olderRow(song({ id: 'no-lengths' })), score: { ...song({ id: 'no-lengths' }), notes: song().notes.map((n) => ({ ...n, durationBeats: undefined })) } as unknown as Score },
      ),
    );

    const listed = importedEntries().then((entries) => entries.sort((a, b) => a.id.localeCompare(b.id)).map((e) => [e.id, e.difficulty, e.measures]));

    await expect(listed).resolves.toEqual([
      ['no-key', 3, 2],
      ['no-lengths', 3, 2],
      ['no-measures', 3, 0],
      ['no-score', 3, 0],
      ['no-tempo', 3, 2],
      ['sound', estimateDifficulty(sound).level, 2],
    ]);
    expect(await loadScore('no-measures')).toEqual(unmeasured);
  });
});
