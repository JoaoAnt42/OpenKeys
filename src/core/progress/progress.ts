import type { Score } from '../types';
import type { TakeResult } from '../judge/types';
import { cardKey } from '../learn/course';
import { getDb, type MeasureStatRecord, type SessionRecord } from './db';
import { localDateKey } from './stats';

/** EMA weight of the newest take in per-measure mastery. */
const MASTERY_ALPHA = 0.35;
export const LESSON_PASS_SCORE = 80;

/** Saves a finished take: session log, practice time, per-measure mastery, lesson. */
export async function recordTake(score: Score, take: TakeResult, opts: { lessonId?: string | null } = {}): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const session: SessionRecord = {
    scoreId: score.id,
    scoreTitle: score.title,
    startedAt: take.startedAt || now,
    durationSec: take.durationSec,
    mode: take.mode,
    hands: take.hands,
    tempoFactor: take.tempoFactor,
    source: take.source,
    accuracy: take.accuracy,
    timing: take.timing,
    dynamics: take.dynamics,
    score: take.score,
    counts: take.practice.length === 0 && take.score > 0,
    notesPlayed: take.notes.length,
    skills: skillContributions(score, take),
  };
  await db.transaction('rw', [db.sessions, db.daily, db.measureStats, db.lessons, db.scores], async () => {
    await db.sessions.add(session);
    await addPracticeTime(take.durationSec, now);
    // Per-measure mastery (EMA), scaled by tempo: practising at 50% counts less towards mastery.
    const tempoWeight = Math.min(1, 0.4 + 0.6 * Math.min(1, take.tempoFactor));
    for (const [m, acc] of take.measureAccuracy) {
      const key: [string, number] = [score.id, m];
      const prev = await db.measureStats.get(key);
      const value = acc * tempoWeight;
      const rec: MeasureStatRecord = prev
        ? { ...prev, attempts: prev.attempts + 1, mastery: prev.mastery * (1 - MASTERY_ALPHA) + value * MASTERY_ALPHA, lastAccuracy: acc, updatedAt: now }
        : { scoreId: score.id, measure: m, attempts: 1, mastery: value * 0.6, lastAccuracy: acc, updatedAt: now };
      await db.measureStats.put(rec);
    }
    if (opts.lessonId) await saveLesson(opts.lessonId, take, now);
    await db.scores.update(score.id, { lastPlayedAt: now });
  });
}

async function saveLesson(lessonId: string, take: TakeResult, now: number) {
  const { lessons } = getDb();
  const prev = await lessons.get(lessonId);
  const passed = take.score >= LESSON_PASS_SCORE && !take.practice.includes('stopped') && !take.practice.includes('part');
  await lessons.put({ ...prev, lessonId, score: Math.max(prev?.score ?? 0, take.score), completedAt: prev?.completedAt ?? (passed ? now : undefined) });
}

export async function setCardRead(lessonId: string, cardId: string, read: boolean): Promise<void> {
  const db = getDb();
  const key = cardKey(lessonId, cardId);
  await db.transaction('rw!', db.lessons, (tx) => {
    const write: PromiseLike<unknown> = read ? db.lessons.put({ lessonId: key }) : db.lessons.delete(key);
    // A reload right after a mark drops a write that is still waiting to commit.
    tx.idbtrans.commit();
    return write;
  });
}

export async function addPracticeTime(seconds: number, now = Date.now()): Promise<void> {
  const db = getDb();
  const date = localDateKey(now);
  const prev = await db.daily.get(date);
  await db.daily.put({ date, seconds: (prev?.seconds ?? 0) + Math.max(0, Math.min(seconds, 4 * 3600)) });
}

export async function measureMastery(scoreId: string): Promise<Map<number, number>> {
  const rows = await getDb().measureStats.where('scoreId').equals(scoreId).toArray();
  return new Map(rows.map((r) => [r.measure, r.mastery]));
}

export async function bestScores(): Promise<Map<string, number>> {
  const best = new Map<string, number>();
  await getDb().sessions.each((s) => {
    if (s.counts && s.score !== undefined) best.set(s.scoreId, Math.max(best.get(s.scoreId) ?? 0, s.score));
  });
  return best;
}

/** Mean mastery over a piece's measures (unplayed measures count 0). */
export function pieceMastery(mastery: Map<number, number>, measureCount: number): number {
  if (!measureCount) return 0;
  let s = 0;
  for (let i = 0; i < measureCount; i++) s += mastery.get(i) ?? 0;
  return s / measureCount;
}

function skillContributions(score: Score, take: TakeResult): SessionRecord['skills'] {
  const twoHands = take.hands === 'both' && score.notes.some((n) => n.hand === 'L') && score.notes.some((n) => n.hand === 'R');
  const skills: NonNullable<SessionRecord['skills']> = { accuracy: take.accuracy };
  if (take.mode !== 'wait') skills.rhythm = take.timing;
  if (take.mode === 'wait' || take.mode === 'playalong') skills.reading = take.accuracy;
  if (take.dynamics !== null) skills.dynamics = take.dynamics;
  if (twoHands) skills.independence = (take.accuracy + take.timing) / 2;
  return skills;
}

/** Full JSON backup of all progress (and imported scores). */
export async function exportBackup(): Promise<string> {
  const db = getDb();
  const data = {
    format: 'openkeys-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    scores: await db.scores.where('builtIn').equals(0).toArray(),
    kv: await db.kv.toArray(),
    calibration: await db.calibration.toArray(),
    sessions: await db.sessions.toArray(),
    measureStats: await db.measureStats.toArray(),
    lessons: await db.lessons.toArray(),
    daily: await db.daily.toArray(),
  };
  return JSON.stringify(data);
}

export async function importBackup(json: string): Promise<{ sessions: number; scores: number }> {
  const data = JSON.parse(json) as Record<string, unknown>;
  if (data.format !== 'openkeys-backup') throw new Error('Not a Duetkeys or OpenKeys backup file.');
  const db = getDb();
  const arr = <T,>(k: string) => (Array.isArray(data[k]) ? (data[k] as T[]) : []);
  await db.transaction('rw', [db.scores, db.kv, db.calibration, db.sessions, db.measureStats, db.lessons, db.daily], async () => {
    await db.scores.bulkPut(arr('scores'));
    await db.kv.bulkPut(arr('kv'));
    await db.calibration.bulkPut(arr('calibration'));
    // Sessions have auto-increment ids: drop ids to avoid clobbering.
    await db.sessions.bulkAdd(arr<SessionRecord>('sessions').map(({ id: _id, ...rest }) => rest as SessionRecord));
    await db.measureStats.bulkPut(arr('measureStats'));
    await db.lessons.bulkPut(arr('lessons'));
    await db.daily.bulkPut(arr('daily'));
  });
  return { sessions: arr('sessions').length, scores: arr('scores').length };
}
