import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Hand, Level, Score } from '../src/core/types';
import { OpenKeysDB, setDb, getDb, kvGet, type StoredScore } from '../src/core/progress/db';
import { BUILT_IN_SONGS } from '../src/core/content/songs';
import { builtInScore, deleteImportedScore, importedEntries, loadScore, saveImportedScore } from '../src/core/progress/library';
import { importBackup, measureMastery, recordTake } from '../src/core/progress/progress';
import { buildMeasures } from '../src/core/score/tempo';
import { summarizeTake } from '../src/core/judge/scoring';

type Written = [startBeat: number, durationBeats: number, midi: number];

const MELODY: Written[] = [72, 74, 76, 77, 79, 81].map((midi, beat) => [beat, 1, midi]);
const BASS_UP_TO_4_NOTES: Written[] = [[0, 4, 36], [0, 4, 40], [0, 4, 43], [0, 4, 48], [4, 2, 43]];
const BASS_UP_TO_3_NOTES = BASS_UP_TO_4_NOTES.filter(([, , midi]) => midi !== 40);

const LEVEL_IDS = ['midi-song~L1', 'midi-song~L2', 'midi-song~L3', 'midi-song~L4', 'midi-song'];
const LEVELS = [
  ['midi-song~L1', 1],
  ['midi-song~L2', 2],
  ['midi-song~L3', 3],
  ['midi-song~L4', 4],
  ['midi-song', 5],
];

function song({ id = 'midi-song', title = 'Song', left = BASS_UP_TO_4_NOTES } = {}): Score {
  const timeSignatures = [{ beat: 0, numerator: 4, denominator: 4 }];
  const inHand = (hand: Hand) => ([startBeat, durationBeats, midi]: Written) => ({
    id: `${hand}${startBeat}-${midi}`,
    midi,
    startBeat,
    durationBeats,
    hand,
    measure: Math.floor(startBeat / 4),
  });
  return {
    id,
    title,
    source: 'midi',
    tempoMap: [{ beat: 0, bpm: 120 }],
    timeSignatures,
    keySignatures: [{ beat: 0, fifths: 0, mode: 'major' }],
    measures: buildMeasures(timeSignatures, 6),
    notes: [...MELODY.map(inHand('R')), ...left.map(inHand('L'))].sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi),
  };
}

const asLevel = (id: string, level: Level): Score => ({ ...song(), id, level });

const olderRow = (score: Score): StoredScore => ({ id: score.id, title: score.title, builtIn: 0, addedAt: 1000, lastPlayedAt: 1000, difficulty: 3, score });

const statsRow = (scoreId: string) => ({ scoreId, measure: 0, attempts: 3, mastery: 0.8, lastAccuracy: 0.9, updatedAt: 1000 });

const reviewRow = (scoreId: string) => ({
  id: `${scoreId}:0-0`,
  scoreId,
  scoreTitle: 'Song',
  startMeasure: 0,
  endMeasure: 0,
  tempoFactor: 0.7,
  easiness: 2.5,
  interval: 0,
  repetitions: 0,
  due: 2000,
  createdAt: 1000,
});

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

describe('progress of difficulty levels', () => {
  beforeEach(() => setDb(new OpenKeysDB('test-' + Math.random())));
  afterEach(() => vi.restoreAllMocks());

  it('changes only the practised level stats and reviews', async () => {
    await saveImportedScore(song());
    await practiseMissingFirstBar(await load('midi-song'));
    const fullPieceStats = await getDb().measureStats.where('scoreId').equals('midi-song').toArray();

    await practiseMissingFirstBar(await load('midi-song~L2'));

    expect(await getDb().measureStats.where('scoreId').equals('midi-song').toArray()).toEqual(fullPieceStats);
    expect((await getDb().measureStats.toArray()).map((s) => [s.scoreId, s.measure, s.attempts])).toEqual([
      ['midi-song', 0, 1],
      ['midi-song', 1, 1],
      ['midi-song~L2', 0, 1],
      ['midi-song~L2', 1, 1],
    ]);
    expect((await getDb().reviews.toArray()).map((r) => r.scoreId)).toEqual(['midi-song', 'midi-song~L2']);
  });

  it('gives levels to a piece imported before levels existed', async () => {
    await getDb().scores.put(olderRow(song()));

    const entries = await importedEntries();

    expect(entries.map((e) => e.id)).toEqual(['midi-song']);
    expect(entries[0].variants?.map((v) => [v.id, v.label])).toEqual(LEVELS.map(([id, level]) => [id, `Level ${level}`]));
    const loaded = await Promise.all(LEVEL_IDS.map((id) => load(id)));
    expect(loaded.map((s) => [s.id, s.level])).toEqual(LEVELS);
  });

  it('keeps earlier progress of an imported piece on its hardest level', async () => {
    await getDb().scores.put(olderRow(song()));
    await getDb().measureStats.put(statsRow('midi-song'));

    const [entry] = await importedEntries();

    const hardest = entry.variants?.[entry.variants.length - 1];
    expect(hardest).toMatchObject({ id: 'midi-song', label: 'Level 5' });
    expect(await loadScore('midi-song')).toMatchObject({ level: 5 });
    expect([...(await measureMastery(hardest!.id))]).toEqual([[0, 0.8]]);
  });

  it('opens the practised level again from Continue and from its review', async () => {
    await saveImportedScore(song());

    await practiseMissingFirstBar(asLevel('midi-song~L2', 2));

    const lastPiece = await kvGet<string>('lastPiece');
    const reviews = await getDb().reviews.toArray();
    expect(lastPiece).toBe('midi-song~L2');
    expect(reviews.map((r) => r.scoreId)).toEqual(['midi-song~L2']);
    expect(await loadScore(lastPiece!)).toMatchObject({ id: 'midi-song~L2', level: 2 });
    expect(await loadScore(reviews[0].scoreId)).toMatchObject({ id: 'midi-song~L2', level: 2 });
  });

  it('shows the level in reviews and history of an imported piece but not of a built-in song', async () => {
    const other = song({ id: 'midi-other', title: 'Other', left: BASS_UP_TO_3_NOTES });
    await saveImportedScore(song());
    await saveImportedScore(other);

    await practiseMissingFirstBar(asLevel('midi-song~L2', 2));
    await practiseMissingFirstBar(asLevel('midi-song', 5));
    await practiseMissingFirstBar(other);
    await practiseMissingFirstBar(builtInScore(BUILT_IN_SONGS.find((s) => s.id === 'ode')!, 'easy'));

    const titles = ['Song (Level 2)', 'Song (Level 5)', 'Other (Level 4)', 'Ode to Joy'];
    expect((await getDb().sessions.toArray()).map((s) => s.scoreTitle)).toEqual(titles);
    expect((await getDb().reviews.toArray()).map((r) => r.scoreTitle).sort()).toEqual([...titles].sort());
  });

  it('counts practising an easier level as playing the piece', async () => {
    await getDb().scores.put(olderRow(song()));
    vi.spyOn(Date, 'now').mockReturnValue(5000);

    await practiseMissingFirstBar(asLevel('midi-song~L2', 2));

    expect((await importedEntries()).map((e) => [e.id, e.lastPlayedAt])).toEqual([['midi-song', 5000]]);
  });

  it('removes the progress and reviews of every level when the piece is deleted', async () => {
    await saveImportedScore(song());
    await saveImportedScore(song({ id: 'midi-song-2', title: 'Other' }));
    for (const id of [...LEVEL_IDS, 'midi-song-2~L2', 'midi-song-2']) {
      await getDb().measureStats.put(statsRow(id));
      await getDb().reviews.put(reviewRow(id));
    }

    await deleteImportedScore('midi-song');

    expect((await getDb().measureStats.toArray()).map((s) => s.scoreId)).toEqual(['midi-song-2', 'midi-song-2~L2']);
    expect((await getDb().reviews.toArray()).map((r) => r.scoreId)).toEqual(['midi-song-2', 'midi-song-2~L2']);
  });

  it('opens a review of a level an edit removed on the hardest offered level below it', async () => {
    await saveImportedScore(song());
    await practiseMissingFirstBar(asLevel('midi-song~L4', 4));

    await saveImportedScore(song({ left: [] }));

    const [review] = await getDb().reviews.toArray();
    expect(review.scoreId).toBe('midi-song~L4');
    expect(await loadScore(review.scoreId)).toMatchObject({ id: 'midi-song~L2', level: 2 });
  });

  it('still lists and opens a piece whose levels cannot be worked out, without affecting the others', async () => {
    const sound = song({ id: 'broken', title: 'Broken' });
    const broken = { ...sound, notes: [...sound.notes, null] };
    await saveImportedScore(song());
    await importBackup(JSON.stringify({ format: 'openkeys-backup', scores: [{ ...olderRow(sound), score: broken }] }));

    const entries = (await importedEntries()).sort((a, b) => a.id.localeCompare(b.id));

    expect(entries.map((e) => [e.id, e.variants?.map((v) => v.id) ?? [e.id]])).toEqual([
      ['broken', ['broken']],
      ['midi-song', LEVEL_IDS],
    ]);
    expect(await loadScore('broken')).toEqual(broken);
  });
});
