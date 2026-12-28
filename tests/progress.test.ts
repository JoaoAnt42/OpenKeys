import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { streakDays, localDateKey, DAY_MS } from '../src/core/progress/stats';
import { OpenKeysDB, setDb, getDb, type LessonRecord } from '../src/core/progress/db';
import * as progress from '../src/core/progress/progress';
import { recordTake, measureMastery, exportBackup, importBackup } from '../src/core/progress/progress';
import { summarizeTake } from '../src/core/judge/scoring';
import type { TakeResult } from '../src/core/judge/types';
import { odeRH } from './synth';

describe('streak', () => {
  it('counts streak days', () => {
    expect(streakDays).toBeTypeOf('function');
    const now = Date.now();
    const days = [0, 1, 2, 4].map((d) => ({ date: localDateKey(now - d * DAY_MS), seconds: 300 }));
    expect(streakDays(days, now)).toBe(3);
  });
});

const freshDb = () => setDb(new OpenKeysDB('test-' + Math.random()));

function scoredTake(score: number, practice: string[], verdict: 'perfect' | 'missed' = 'perfect'): TakeResult {
  const song = odeRH();
  const results = song.notes.map((n) => ({ noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict, offsetMs: 0, confidence: 1 }));
  const take = summarizeTake(song, results, [], { scoreId: song.id, mode: 'playalong', hands: 'R', tempoFactor: 1, source: 'virtual', startedAt: Date.now(), durationSec: 30, timingJudged: true });
  return { ...take, score, practice } as TakeResult;
}

function takeWithWrongBar() {
  const score = odeRH();
  const results = score.notes.map((n) => ({ noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: n.measure === 2 ? ('wrong' as const) : ('perfect' as const), offsetMs: 0, confidence: 1 }));
  const take = summarizeTake(score, results, [], { scoreId: score.id, mode: 'playalong', hands: 'R', tempoFactor: 1, source: 'virtual', startedAt: Date.now(), durationSec: 120, timingJudged: true });
  return { score, take };
}

const review = { id: 'song:0-0', scoreId: 'song', scoreTitle: 'Song', startMeasure: 0, endMeasure: 0, tempoFactor: 0.7, easiness: 2.5, interval: 0, repetitions: 0, due: 1, createdAt: 1 };

const lessonRows = async () => Object.fromEntries((await getDb().lessons.toArray()).map((r) => [r.lessonId, { score: r.score, completedAt: r.completedAt }]));

const bestScores = async () => (progress as { bestScores?: () => Promise<Map<string, number>> }).bestScores?.();

describe('progress store', () => {
  it('saves the take, practice time and bar mastery of a take with trouble spots, and no review', async () => {
    freshDb();
    const { score, take } = takeWithWrongBar();
    expect(take.troubleSpots.length).toBeGreaterThan(0);

    await recordTake(score, take);

    const mastery = await measureMastery(score.id);
    expect(mastery.get(0)!).toBeGreaterThan(mastery.get(2) ?? 0);
    expect((await getDb().sessions.toArray()).map((s) => s.scoreId)).toEqual([score.id]);
    expect((await getDb().daily.toArray()).map((d) => d.seconds)).toEqual([120]);
    expect(await getDb().table('reviews').toArray()).toEqual([]);
  });

  it('leaves saved reviews out of a new backup, which still restores the take and bar mastery', async () => {
    freshDb();
    const { score, take } = takeWithWrongBar();
    await recordTake(score, take);
    await getDb().table('reviews').put(review);

    const backup = await exportBackup();

    expect(JSON.parse(backup)).not.toHaveProperty('reviews');
    freshDb();
    expect((await importBackup(backup)).sessions).toBe(1);
    expect(await getDb().measureStats.count()).toBeGreaterThan(0);
  });

  it('restores everything but the reviews from a backup that still has them', async () => {
    freshDb();
    const saved = {
      scores: [{ id: 'song', title: 'Song', builtIn: 0, addedAt: 1, difficulty: 3, score: odeRH() }],
      kv: [{ key: 'sightLevel', value: 4 }],
      calibration: [{ profile: 'virtual', updatedAt: 1, data: {} }],
      sessions: [{ id: 1, scoreId: 'song', startedAt: 1 }],
      measureStats: [{ scoreId: 'song', measure: 0, attempts: 1, mastery: 0.5, lastAccuracy: 0.5, updatedAt: 1 }],
      lessons: [{ lessonId: 'L1:piece', score: 90, completedAt: 1 }],
      daily: [{ date: '2026-01-01', seconds: 60 }],
    };

    await importBackup(JSON.stringify({ format: 'openkeys-backup', version: 1, ...saved, reviews: [review] }));

    for (const [table, rows] of Object.entries(saved)) expect(await getDb().table(table).toArray(), table).toEqual(rows);
    expect(await getDb().table('reviews').toArray()).toEqual([]);
  });

  it('completes a lesson only when the whole piece is played to the end with 80 or more', async () => {
    freshDb();
    const finish = (lessonId: string, take: TakeResult) => recordTake(odeRH(), take, { lessonId });
    await finish('below-80', scoredTake(79, []));
    await finish('passage', scoredTake(100, ['part']));
    await finish('stopped-early', scoredTake(100, ['stopped']));
    await finish('reaches-80', scoredTake(80, ['mode', 'slow'], 'missed'));
    expect(await lessonRows()).toEqual({
      'below-80': { score: 79, completedAt: undefined },
      passage: { score: 100, completedAt: undefined },
      'stopped-early': { score: 100, completedAt: undefined },
      'reaches-80': { score: 80, completedAt: expect.any(Number) },
    });
  });

  it('keeps lessons done with stars, also from an old backup, and never takes a done lesson back', async () => {
    freshDb();
    await getDb().lessons.put({ lessonId: 'two-stars', stars: 2, completedAt: 1 } as LessonRecord);
    await getDb().lessons.put({ lessonId: 'one-star', stars: 1 } as LessonRecord);
    await importBackup(JSON.stringify({ format: 'openkeys-backup', version: 1, lessons: [{ lessonId: 'restored', stars: 3, completedAt: 2 }] }));
    await recordTake(odeRH(), scoredTake(80, [], 'missed'), { lessonId: 'one-star' });
    const oneStarDoneAt = (await getDb().lessons.get('one-star'))!.completedAt;
    for (const lessonId of ['two-stars', 'restored', 'one-star']) await recordTake(odeRH(), scoredTake(30, [], 'missed'), { lessonId });
    expect(await lessonRows()).toEqual({
      'two-stars': { score: 30, completedAt: 1 },
      restored: { score: 30, completedAt: 2 },
      'one-star': { score: 80, completedAt: oneStarDoneAt ?? expect.any(Number) },
    });
  });

  it('brings the best scores back with a restored backup, leaving practice takes out', async () => {
    freshDb();
    const finish = (id: string, take: TakeResult) => recordTake({ ...odeRH(), id }, take);
    await finish('a', scoredTake(71, []));
    await finish('a', scoredTake(92, []));
    await finish('a', scoredTake(99, ['slow']));
    await finish('b', scoredTake(64, []));
    await finish('practice-only', scoredTake(100, ['mode']));
    const backup = await progress.exportBackup();
    freshDb();
    await importBackup(backup);
    expect(await bestScores()).toEqual(
      new Map([
        ['a', 92],
        ['b', 64],
      ]),
    );
  });

  it('never makes a take that scored 0 the best score', async () => {
    freshDb();
    await recordTake(odeRH(), scoredTake(0, [], 'missed'));
    expect(await bestScores()).toEqual(new Map());
  });
});
