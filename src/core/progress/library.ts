import type { Level, Score } from '../types';
import { BUILT_IN_SONGS, SONG_LICENSE, type BuiltInSong } from '../content/songs';
import { parseAbc } from '../score/abc';
import { parseMusicXml } from '../score/musicxml';
import { estimateDifficulty } from '../score/difficulty';
import { deriveLevels, levelId, parseLevelId } from '../score/levels';
import { getDb, type StoredScore } from './db';

export type Variant = 'R' | 'easy' | 'full';

const VARIANT_LABEL: Record<Variant, string> = { R: 'Right hand', easy: 'Easy (both hands)', full: 'Full' };

const ALL_LEVELS: Level[] = [1, 2, 3, 4, 5];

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
  const base = xml ? parseMusicXml(xml) : parseAbc(abc, { id });
  const license = xml ? song.fullLicense ?? SONG_LICENSE : SONG_LICENSE;
  let score: Score = { ...base, id, title: song.title, composer: song.composer, license, tags: ['built-in', ...song.tags], pieceId: song.id, variant: VARIANT_LABEL[variant] };
  if (variant === 'R') {
    const notes = score.notes.filter((n) => n.hand === 'R');
    score = { ...score, notes, abc: undefined };
  }
  cache.set(id, score);
  return score;
}

export function builtInVariants(song: BuiltInSong): Variant[] {
  return song.full || song.fullMusicXml ? ['R', 'easy', 'full'] : ['R', 'easy'];
}

export interface LibraryEntry {
  id: string;
  title: string;
  composer?: string;
  builtIn: boolean;
  /** 1-10; for songs with several arrangements, the easiest one. */
  difficulty: number;
  /** The hardest arrangement; the same as `difficulty` when there is only one. */
  maxDifficulty: number;
  pieceId?: string;
  variants: { id: string; label: string; difficulty: number }[];
  notesMoved?: boolean;
  blurb?: string;
  addedAt?: number;
  lastPlayedAt?: number;
  measures: number;
  durationSec?: number;
}

const diffCache = new Map<string, number>();

function difficultyOf(score: Score): number {
  const d = diffCache.get(score.id);
  if (d !== undefined) return d;
  const v = estimateDifficulty(score).level;
  diffCache.set(score.id, v);
  return v;
}

function difficultyRange(variants: LibraryEntry['variants']): { difficulty: number; maxDifficulty: number } {
  const ratings = variants.map((v) => v.difficulty);
  return { difficulty: Math.min(...ratings), maxDifficulty: Math.max(...ratings) };
}

export function builtInEntries(): LibraryEntry[] {
  return BUILT_IN_SONGS.map((song) => {
    const variants = builtInVariants(song).map((variant) => {
      const s = builtInScore(song, variant);
      return { id: s.id, label: VARIANT_LABEL[variant], difficulty: difficultyOf(s) };
    });
    const easy = builtInScore(song, 'easy');
    return {
      id: builtInId(song.id, 'easy'),
      title: song.title,
      composer: song.composer,
      builtIn: true,
      ...difficultyRange(variants),
      pieceId: song.id,
      variants,
      blurb: song.blurb,
      measures: easy.measures.length,
    };
  });
}

type Arrangements = Pick<LibraryEntry, 'variants' | 'notesMoved'>;

const arrangementCache = new Map<string, { scoreJson: string; arrangements: Arrangements }>();

export function forgetArrangements(id: string): void {
  arrangementCache.delete(id);
}

function importedArrangements(row: StoredScore): Arrangements {
  const scoreJson = JSON.stringify(row.score);
  const hit = arrangementCache.get(row.id);
  if (hit && hit.scoreJson === scoreJson) return hit.arrangements;
  try {
    const levels = deriveLevels(row.score);
    const arrangements = {
      variants: levels.map((s) => ({ id: s.id, label: s.variant!, difficulty: estimateDifficulty(s).level })),
      notesMoved: levels.some((s) => s.level === 2),
    };
    arrangementCache.set(row.id, { scoreJson, arrangements });
    return arrangements;
  } catch {
    return { variants: [{ id: row.id, label: 'Practise', difficulty: row.difficulty }] };
  }
}

export async function importedEntries(): Promise<LibraryEntry[]> {
  const rows = await getDb().scores.where('builtIn').equals(0).toArray();
  return rows.map((r) => {
    const arrangements = importedArrangements(r);
    return {
      id: r.id,
      title: r.title,
      composer: r.composer,
      builtIn: false,
      ...arrangements,
      ...difficultyRange(arrangements.variants),
      addedAt: r.addedAt,
      lastPlayedAt: r.lastPlayedAt,
      measures: r.score?.measures?.length ?? 0,
    };
  });
}

export type SidebarPiece = LibraryEntry & { openId: string };

const RECENT_PIECES = 5;

async function practisedIdsNewestFirst(): Promise<string[]> {
  const ids = new Set<string>();
  await getDb().sessions.orderBy('startedAt').reverse().each((session) => {
    ids.add(session.scoreId);
  });
  return [...ids];
}

const openingEasiest = (entry: LibraryEntry): SidebarPiece => ({ ...entry, openId: entry.variants[0].id });

export async function sidebarPieces(): Promise<{ recent: SidebarPiece[]; mine: SidebarPiece[]; builtIn: SidebarPiece[] }> {
  const [practised, imported] = await Promise.all([practisedIdsNewestFirst().catch(() => []), importedEntries().catch(() => [])]);
  const mine = imported.map(openingEasiest);
  const builtIn = builtInEntries().map(openingEasiest);
  const pieces = [...builtIn, ...mine];
  const pieceOf = new Map([
    ...pieces.flatMap((piece) => piece.variants.map((v) => [v.id, piece] as const)),
    ...pieces.map((piece) => [piece.id, piece] as const),
  ]);
  const oldestFirst = new Set<SidebarPiece>();
  for (const id of practised.reverse()) {
    const level = parseLevelId(id);
    const piece = pieceOf.get(id) ?? (level && pieceOf.get(level.baseId));
    if (!piece) continue;
    if (piece.variants.some((v) => v.id === id)) piece.openId = id;
    oldestFirst.delete(piece);
    oldestFirst.add(piece);
  }
  return { recent: [...oldestFirst].reverse().slice(0, RECENT_PIECES), mine, builtIn };
}

export function matchesQuery(entry: Pick<LibraryEntry, 'title' | 'composer'>, query: string): boolean {
  return `${entry.title} ${entry.composer ?? ''}`.toLowerCase().includes(query.toLowerCase());
}

export async function importedRow(id: string): Promise<StoredScore | undefined> {
  const scores = getDb().scores;
  const parsed = parseLevelId(id);
  return (await scores.get(id)) ?? (parsed ? await scores.get(parsed.baseId) : undefined);
}

export async function loadImport(id: string): Promise<Score | null> {
  return (await getDb().scores.get(id))?.score ?? null;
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
  forgetArrangements(score.id);
}

export async function deleteImportedScore(id: string): Promise<void> {
  const db = getDb();
  const ids = [id, ...ALL_LEVELS.map((level) => levelId(id, level))];
  await db.transaction('rw', [db.scores, db.measureStats, db.reviews], async () => {
    await db.scores.delete(id);
    await db.measureStats.where('scoreId').anyOf(ids).delete();
    await db.reviews.where('scoreId').anyOf(ids).delete();
  });
  forgetArrangements(id);
}

function hardestLevelUpTo(score: Score, wanted: Level): Score {
  try {
    return deriveLevels(score).findLast((s) => s.level! <= wanted)!;
  } catch {
    return score;
  }
}

/** Any score by id: built-in (parsed on demand) or imported. */
export async function loadScore(id: string): Promise<Score | null> {
  const m = /^builtin-(.+)-(R|easy|full)$/.exec(id);
  if (m) {
    const song = BUILT_IN_SONGS.find((s) => s.id === m[1]);
    return song ? builtInScore(song, m[2] as Variant) : null;
  }
  const row = await importedRow(id);
  if (!row) return null;
  return hardestLevelUpTo(row.score, row.id === id ? 5 : parseLevelId(id)!.level);
}
