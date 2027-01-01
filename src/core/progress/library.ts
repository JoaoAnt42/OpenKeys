import type { Score } from '../types';
import { BUILT_IN_SONGS, SONG_LICENSE, type BuiltInSong } from '../content/songs';
import { parseAbc } from '../score/abc';
import { parseMusicXml } from '../score/musicxml';
import { estimateDifficulty } from '../score/difficulty';
import { getDb, type StoredScore } from './db';

export type Variant = 'R' | 'easy' | 'full';

const VARIANT_LABEL: Partial<Record<Variant, string>> = { R: 'Right hand', easy: 'Easy (both hands)' };

const cache = new Map<string, Score>();

export function builtInId(songId: string, variant: Variant): string {
  return `builtin-${songId}-${variant}`;
}

export function builtInScore(song: BuiltInSong, variant: Variant): Score {
  const id = builtInId(song.id, variant);
  const hit = cache.get(id);
  if (hit) return hit;
  const xml = variant === 'full' ? song.fullMusicXml : undefined;
  const abc = variant === 'full' && song.full ? song.full : song.easy;
  const base = xml ? parseMusicXml(xml) : parseAbc(abc!, { id });
  const license = xml ? song.fullLicense ?? SONG_LICENSE : SONG_LICENSE;
  let score: Score = { ...base, id, title: song.title, composer: song.composer, lang: song.lang, license, tags: ['built-in', ...song.tags], variant: variant === builtInVariants(song).at(-1) ? undefined : VARIANT_LABEL[variant] };
  if (variant === 'R') {
    const notes = score.notes.filter((n) => n.hand === 'R');
    score = { ...score, notes, abc: undefined };
  }
  cache.set(id, score);
  return score;
}

export function builtInVariants(song: BuiltInSong): Variant[] {
  if (!song.easy) return ['full'];
  return song.full || song.fullMusicXml ? ['R', 'easy', 'full'] : ['R', 'easy'];
}

export interface LibraryEntry {
  id: string;
  title: string;
  composer?: string;
  builtIn: boolean;
  /** 1-10. */
  difficulty: number;
  rating: number;
  blurb?: string;
  fullLicense?: string;
  addedAt?: number;
  lastPlayedAt?: number;
  measures: number;
  durationSec?: number;
}

type Difficulty = Pick<LibraryEntry, 'difficulty' | 'rating'>;

const diffCache = new Map<string, Difficulty>();

function difficultyOf(score: Score): Difficulty {
  const d = diffCache.get(score.id);
  if (d) return d;
  const { level, rating } = estimateDifficulty(score);
  const v = { difficulty: level, rating };
  diffCache.set(score.id, v);
  return v;
}

export function builtInEntries(): LibraryEntry[] {
  return BUILT_IN_SONGS.map((song) => {
    const score = builtInScore(song, builtInVariants(song).at(-1)!);
    return {
      id: score.id,
      title: song.title,
      composer: song.composer,
      builtIn: true,
      ...difficultyOf(score),
      blurb: song.blurb,
      fullLicense: song.fullLicense,
      measures: score.measures.length,
    };
  });
}

function importDifficulty(row: StoredScore): Difficulty {
  try {
    const { level, rating } = estimateDifficulty(row.score);
    if (row.score.measures && Number.isFinite(rating)) return { difficulty: level, rating };
  } catch (e) {
    console.warn(`Could not rate the saved piece ${row.id}`, e);
  }
  return { difficulty: row.difficulty, rating: row.difficulty };
}

export async function importedEntries(): Promise<LibraryEntry[]> {
  const rows = await getDb().scores.where('builtIn').equals(0).toArray();
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    composer: r.composer,
    builtIn: false,
    ...importDifficulty(r),
    addedAt: r.addedAt,
    lastPlayedAt: r.lastPlayedAt,
    measures: r.score?.measures?.length ?? 0,
  }));
}

const RECENT_PIECES = 5;

// Imported pieces used to have levels 1 to 5, and progress is still saved under `<id>~L1` to `~L5`.
const oldLevelIds = (id: string) => [1, 2, 3, 4, 5].map((level) => `${id}~L${level}`);
const withoutOldLevel = (id: string) => id.replace(/~L[1-5]$/, '');

export async function sidebarPieces(): Promise<{ recent: LibraryEntry[]; mine: LibraryEntry[]; builtIn: LibraryEntry[] }> {
  const [oldestTakesFirst, mine] = await Promise.all([getDb().sessions.orderBy('startedAt').toArray().catch(() => []), importedEntries().catch(() => [])]);
  const builtIn = builtInEntries();
  const pieceOf = new Map([
    ...BUILT_IN_SONGS.flatMap((song, i) => builtInVariants(song).map((v) => [builtInId(song.id, v), builtIn[i]] as const)),
    ...mine.map((piece) => [piece.id, piece] as const),
  ]);
  const oldestFirst = new Set<LibraryEntry>();
  for (const { scoreId } of oldestTakesFirst) {
    const piece = pieceOf.get(scoreId) ?? pieceOf.get(withoutOldLevel(scoreId));
    if (!piece) continue;
    oldestFirst.delete(piece);
    oldestFirst.add(piece);
  }
  return { recent: [...oldestFirst].reverse().slice(0, RECENT_PIECES), mine, builtIn };
}

export function matchesQuery(entry: Pick<LibraryEntry, 'title' | 'composer'>, query: string): boolean {
  return `${entry.title} ${entry.composer ?? ''}`.toLowerCase().includes(query.toLowerCase());
}

export async function saveImportedScore(score: Score): Promise<void> {
  const rec: StoredScore = {
    id: score.id,
    title: score.title,
    composer: score.composer,
    builtIn: 0,
    addedAt: Date.now(),
    difficulty: estimateDifficulty(score).level,
    score,
  };
  const prev = await getDb().scores.get(score.id);
  if (prev) rec.addedAt = prev.addedAt;
  await getDb().scores.put(rec);
}

export async function deleteImportedScore(id: string): Promise<void> {
  const db = getDb();
  const ids = [id, ...oldLevelIds(id)];
  await db.transaction('rw', [db.scores, db.measureStats, db.reviews], async () => {
    await db.scores.delete(id);
    await db.measureStats.where('scoreId').anyOf(ids).delete();
    await db.reviews.where('scoreId').anyOf(ids).delete();
  });
}

/** Any score by id: built-in (parsed on demand) or imported. */
export async function loadScore(id: string): Promise<Score | null> {
  const m = /^builtin-(.+)-(R|easy|full)$/.exec(id);
  if (m) {
    const song = BUILT_IN_SONGS.find((s) => s.id === m[1]);
    return song ? builtInScore(song, m[2] as Variant) : null;
  }
  const scores = getDb().scores;
  const row = (await scores.get(id)) ?? (await scores.get(withoutOldLevel(id)));
  return row?.score ?? null;
}
