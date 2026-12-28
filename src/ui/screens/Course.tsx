import { useEffect, useState } from 'react';
import { COURSE, lessonKey, type Lesson } from '../../core/learn/course';
import { getDb, type LessonRecord } from '../../core/progress/db';
import { LESSON_PASS_SCORE } from '../../core/progress/progress';
import { parseAbc } from '../../core/score/abc';
import { hashId } from '../../core/score/ids';
import { builtInScore } from '../../core/progress/library';
import { songById } from '../../core/content/songs';
import { useApp } from '../store';
import { openPractice } from '../learn/open';
import { MiniKeyboard } from '../learn/MiniKeyboard';
import { Icon } from '../components/Icon';

export async function lessonRows(): Promise<Map<string, LessonRecord>> {
  const rows = await getDb().lessons.toArray();
  return new Map(rows.map((r) => [r.lessonId, r]));
}

const EXERCISE_PASS_SCORE = 60;

/** Rows saved before scores were done at 2 stars. */
export const lessonDone = (row?: LessonRecord) => !!row?.completedAt || (row?.stars ?? 0) >= 2;
const exerciseDone = (row?: LessonRecord) => (row?.score ?? 0) >= EXERCISE_PASS_SCORE || (row?.stars ?? 0) > 0;

export function nextLessonIndex(rows: Map<string, LessonRecord>): number {
  const i = COURSE.findIndex((l) => !lessonDone(rows.get(lessonKey(l.id, 'piece'))));
  return i < 0 ? COURSE.length - 1 : i;
}

function LessonScore({ row }: { row?: LessonRecord }) {
  if (row?.score !== undefined) return <div className="small">{row.score} / 100</div>;
  return lessonDone(row) ? <div className="small">Done</div> : null;
}

export function Course() {
  const [rows, setRows] = useState<Map<string, LessonRecord>>(new Map());
  const [open, setOpen] = useState<Lesson | null>(null);
  useEffect(() => void lessonRows().then(setRows), [open]);
  const next = nextLessonIndex(rows);
  if (open) return <LessonView lesson={open} rows={rows} onBack={() => setOpen(null)} />;
  return (
    <div className="page">
      <h1>Course</h1>
      <p className="muted">Seven short lessons from your first notes to complete pieces. A lesson is done when you score {LESSON_PASS_SCORE} or more on its piece. Nothing is locked: skip ahead whenever you like.</p>
      <div className="lesson-map">
        {COURSE.map((l, i) => {
          const piece = rows.get(lessonKey(l.id, 'piece'));
          const done = lessonDone(piece);
          return (
            <div key={l.id} className={`card lesson-node${done ? ' done' : ''}`} >
              <div className="num" aria-hidden="true">
                {l.number}
              </div>
              <div className="grow">
                <h3 style={{ margin: 0 }}>
                  <span className="sr-only">Lesson {l.number}: </span>
                  {l.title} {i === next && <span className="pill">Next</span>}
                </h3>
                <div className="muted small">{l.summary}</div>
                <LessonScore row={piece} />
              </div>
              <button className={`btn ${i === next ? 'primary' : ''}`} onClick={() => setOpen(l)}>
                {done ? 'Review' : i === next ? 'Start' : 'Open'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LessonView({ lesson, rows, onBack }: { lesson: Lesson; rows: Map<string, LessonRecord>; onBack: () => void }) {
  const [card, setCard] = useState(0);
  const set = useApp((s) => s.set);
  const c = lesson.cards[card];
  const song = songById(lesson.piece.songId)!;
  const row = (k: string) => rows.get(lessonKey(lesson.id, k));
  // One ink button at a time: read the cards, then the first exercise not done yet, then the piece.
  const reading = card < lesson.cards.length - 1;
  const nextExercise = lesson.exercises.findIndex((ex) => !exerciseDone(row(ex.id)));
  const startExercise = (i: number) => {
    const ex = lesson.exercises[i];
    const score = { ...parseAbc(ex.abc, { id: hashId(ex.abc, `lesson-${ex.id}`) }), tags: ['lesson'] };
    openPractice(score, { mode: ex.mode, hands: ex.hands ?? 'R', tempo: ex.mode === 'playalong' ? 0.8 : 1 }, lessonKey(lesson.id, ex.id));
  };
  return (
    <div className="page">
      <button className="btn ghost back" onClick={onBack}>
        <Icon name="chevron-left" size={18} /> All lessons
      </button>
      <h1>
        Lesson {lesson.number}: {lesson.title}
      </h1>
      <section className="card" style={{ marginBottom: 20 }} aria-live="polite">
        <div className="muted small">
          Card {card + 1} of {lesson.cards.length}
        </div>
        <h2>{c.title}</h2>
        {c.body.map((p, i) => (
          <p key={i} dangerouslySetInnerHTML={{ __html: p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') }} />
        ))}
        {c.keys && <MiniKeyboard keys={c.keys} fingers={c.fingers} />}
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn" disabled={card === 0} onClick={() => setCard(card - 1)}>
            Previous
          </button>
          <button className="btn primary" disabled={card === lesson.cards.length - 1} onClick={() => setCard(card + 1)}>
            Next card
          </button>
          {lesson.calibration && (
            <button className="btn" onClick={() => set({ calibrationOpen: true })}>
              Set up my keyboard (calibration)
            </button>
          )}
        </div>
      </section>
      <h2>Exercises</h2>
      <div className="col" style={{ marginBottom: 20 }}>
        {lesson.exercises.map((ex, i) => (
          <div className="card row" key={ex.id}>
            <div className="grow">
              <b>{ex.title}</b>
              <div className="muted small">{ex.hint}</div>
            </div>
            <LessonScore row={row(ex.id)} />
            <button className={`btn${!reading && i === nextExercise ? ' primary' : ''}`} onClick={() => startExercise(i)}>
              Practise
            </button>
          </div>
        ))}
      </div>
      <h2>Piece</h2>
      <div className="card row">
        <div className="grow">
          <b>{song.title}</b> <span className="muted">· {song.composer}</span>
          <div className="muted small">{song.blurb} Score {LESSON_PASS_SCORE} or more to complete the lesson.</div>
        </div>
        <LessonScore row={row('piece')} />
        <button className={`btn${!reading && nextExercise < 0 ? ' primary' : ''}`} onClick={() => openPractice(builtInScore(song, lesson.piece.variant), { mode: lesson.piece.mode, hands: lesson.piece.hands }, lessonKey(lesson.id, 'piece'))}>
          Play the piece
        </button>
      </div>
    </div>
  );
}
