import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { sm2, SM2_INITIAL, qualityFromAccuracy, streakDays, localDateKey, DAY_MS } from '../src/core/progress/sm2';
import { OpenKeysDB, setDb, getDb, type LessonRecord } from '../src/core/progress/db';
import * as progress from '../src/core/progress/progress';
import { recordTake, gradeReview, dueReviews, measureMastery, exportBackup, importBackup } from '../src/core/progress/progress';
import { summarizeTake } from '../src/core/judge/scoring';
import type { TakeResult } from '../src/core/judge/types';
import { odeRH } from './synth';

describe('SM-2', () => {
  it('grows intervals on success and resets on failure', () => {
    let s = SM2_INITIAL;
    s = sm2(s, 5);
    expect(s.interval).toBe(1);
    s = sm2(s, 5);
    expect(s.interval).toBe(3);
    s = sm2(s, 4);
    expect(s.interval).toBeGreaterThan(6);
    s = sm2(s, 1);
    expect(s.interval).toBe(1);
    expect(s.repetitions).toBe(0);
    expect(qualityFromAccuracy(0.99)).toBe(5);
    expect(qualityFromAccuracy(0.4)).toBe(0);
  });
  it('counts streak days', () => {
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

const lessonRows = async () => Object.fromEntries((await getDb().lessons.toArray()).map((r) => [r.lessonId, { score: r.score, completedAt: r.completedAt }]));

const bestScores = async () => (progress as { bestScores?: () => Promise<Map<string, number>> }).bestScores?.();

describe('progress store', () => {
  it('records takes, mastery, reviews and round-trips a backup', async () => {
    setDb(new OpenKeysDB('test-' + Math.random()));
    const score = odeRH();
    const results = score.notes.map((n) => ({ noteId: n.id, midi: n.midi, hand: n.hand, measure: n.measure, startBeat: n.startBeat, verdict: n.measure === 2 ? ('wrong' as const) : ('perfect' as const), offsetMs: 0, confidence: 1 }));
    const take = summarizeTake(score, results, [], { scoreId: score.id, mode: 'playalong', hands: 'R', tempoFactor: 1, source: 'virtual', startedAt: Date.now(), durationSec: 120, timingJudged: true });
    expect(take.troubleSpots.length).toBeGreaterThan(0);
    await recordTake(score, take, { lessonId: 'L1:piece' });
    const m = await measureMastery(score.id);
    expect(m.get(0)!).toBeGreaterThan(m.get(2) ?? 0);
    const reviews = await getDb().reviews.toArray();
    expect(reviews.length).toBe(take.troubleSpots.length);
    expect((await dueReviews(Date.now() + DAY_MS)).length).toBe(reviews.length);
    await gradeReview(reviews[0].id, 1);
    expect((await getDb().reviews.get(reviews[0].id))!.repetitions).toBe(1);
    expect((await getDb().lessons.get('L1:piece'))!.score).toBe(take.score);
    const backup = await exportBackup();
    setDb(new OpenKeysDB('test-' + Math.random()));
    const r = await importBackup(backup);
    expect(r.sessions).toBe(1);
    expect(await getDb().measureStats.count()).toBeGreaterThan(0);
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
