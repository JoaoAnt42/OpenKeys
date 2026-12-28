import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { COURSE, cardKey, lessonById, lessonKey, type Lesson, type LessonCard } from '../../core/learn/course';
import { getDb, type LessonRecord } from '../../core/progress/db';
import { LESSON_PASS_SCORE, setCardRead } from '../../core/progress/progress';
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

const rich = (p: string) => p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

const showTop = (page: HTMLElement | null) => {
  page?.closest('.main')?.scrollTo(0, 0);
};

const readCount = (lesson: Lesson, rows: Map<string, LessonRecord>) => lesson.cards.filter((c) => rows.has(cardKey(lesson.id, c.id))).length;

function LessonProgress({ lesson, rows }: { lesson: Lesson; rows: Map<string, LessonRecord> }) {
  const exercises = lesson.exercises.filter((ex) => exerciseDone(rows.get(lessonKey(lesson.id, ex.id)))).length;
  const score = rows.get(lessonKey(lesson.id, 'piece'))?.score;
  return (
    <div className="muted small lesson-progress">
      {`${readCount(lesson, rows)} of ${lesson.cards.length} cards read · ${exercises} of ${lesson.exercises.length} ${lesson.exercises.length === 1 ? 'exercise' : 'exercises'} done`}
      {score !== undefined && (
        <>
          {' · Piece '}
          <span>{score} / 100</span>
        </>
      )}
    </div>
  );
}

const lessonStarted = (lesson: Lesson, rows: Map<string, LessonRecord>) => readCount(lesson, rows) > 0 || ['piece', ...lesson.exercises.map((ex) => ex.id)].some((part) => rows.has(lessonKey(lesson.id, part)));

function LessonScore({ row }: { row?: LessonRecord }) {
  if (row?.score !== undefined) return <div className="small">{row.score} / 100</div>;
  return lessonDone(row) ? <div className="small">Done</div> : null;
}

export function Course() {
  const [rows, setRows] = useState<Map<string, LessonRecord>>();
  const openLesson = useApp((s) => s.openLesson);
  const set = useApp((s) => s.set);
  const [returning, setReturning] = useState(() => useApp.getState().leftForExercise);
  useEffect(() => set({ leftForExercise: false }), []);
  useEffect(() => void lessonRows().then(setRows, () => setRows((shown) => shown ?? new Map())), [openLesson]);
  const saved = rows ?? new Map<string, LessonRecord>();
  const lesson = openLesson ? lessonById(openLesson) : undefined;
  if (lesson) {
    // Scrolling to the exercises before the rows are in would let the page move under the reader.
    if (returning && !rows) return <div className="page course-page" />;
    return <LessonView key={lesson.id} lesson={lesson} rows={saved} atExercises={returning} onRows={setRows} onBack={() => set({ openLesson: null })} />;
  }
  const next = nextLessonIndex(saved);
  return (
    <div className="page course-page" ref={showTop}>
      <h1>Course</h1>
      <p className="muted">Seven short lessons from your first notes to complete pieces. A lesson is done when you score {LESSON_PASS_SCORE} or more on its piece. Nothing is locked: skip ahead whenever you like.</p>
      <div className="lesson-map">
        {COURSE.map((l, i) => {
          const done = lessonDone(saved.get(lessonKey(l.id, 'piece')));
          const isNext = i === next && !done;
          return (
            <div key={l.id} className={`card lesson-node${done ? ' done' : ''}`}>
              <div className="num" aria-hidden="true">
                {l.number}
              </div>
              <div>
                <h3>
                  <span className="sr-only">Lesson {l.number}: </span>
                  {l.title} {isNext && <span className="pill">Next</span>} {done && <span className="pill good">Done</span>}
                </h3>
                <div className="muted">{l.summary}</div>
                <LessonProgress lesson={l} rows={saved} />
              </div>
              <button
                className={`btn${isNext ? ' primary' : ''}`}
                onClick={() => {
                  setReturning(false);
                  set({ openLesson: l.id });
                }}
              >
                {!isNext ? 'Open' : lessonStarted(l, saved) ? 'Continue' : 'Start'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReadCard({ card, position, read, primary, onToggle }: { card: LessonCard; position: number; read: boolean; primary: boolean; onToggle: () => void }) {
  return (
    <section className={`card read-card${read ? ' read' : ''}`}>
      <div className="num" aria-hidden="true">
        {read ? <Icon name="check" size={20} /> : position}
      </div>
      <h2>{card.title}</h2>
      <div className="read-body">
        {card.body.map((p, i) => (
          <p key={i} dangerouslySetInnerHTML={{ __html: rich(p) }} />
        ))}
        {card.keys && <MiniKeyboard keys={card.keys} fingers={card.fingers} flats={card.flats} />}
        <button className={`btn${primary ? ' primary' : ''}`} onClick={onToggle}>
          {read ? 'Mark as unread' : 'Mark as read'}
        </button>
      </div>
    </section>
  );
}

function LessonView({ lesson, rows, atExercises, onRows, onBack }: { lesson: Lesson; rows: Map<string, LessonRecord>; atExercises: boolean; onRows: Dispatch<SetStateAction<Map<string, LessonRecord> | undefined>>; onBack: () => void }) {
  const set = useApp((s) => s.set);
  const toast = useApp((s) => s.toast);
  const exercises = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (atExercises) exercises.current!.scrollIntoView();
  }, []);
  const song = songById(lesson.piece.songId)!;
  const row = (k: string) => rows.get(lessonKey(lesson.id, k));
  // One ink button at a time: read the cards, then the first exercise not done yet, then the piece.
  const nextCard = lesson.cards.findIndex((c) => !rows.has(cardKey(lesson.id, c.id)));
  const reading = nextCard >= 0;
  const nextExercise = lesson.exercises.findIndex((ex) => !exerciseDone(row(ex.id)));
  const mark = (key: string, read: boolean) =>
    setCardRead(key, read).then(
      () =>
        onRows((shown) => {
          const next = new Map(shown);
          if (read) next.set(key, { lessonId: key });
          else next.delete(key);
          return next;
        }),
      () => toast('Could not save that.', 'bad'),
    );
  const practise = (...args: Parameters<typeof openPractice>) => {
    set({ leftForExercise: true });
    openPractice(...args);
  };
  const startExercise = (i: number) => {
    const ex = lesson.exercises[i];
    const score = { ...parseAbc(ex.abc, { id: hashId(ex.abc, `lesson-${ex.id}`) }), tags: ['lesson'] };
    practise(score, { mode: ex.mode, hands: ex.hands ?? 'R', tempo: ex.mode === 'playalong' ? 0.8 : 1 }, lessonKey(lesson.id, ex.id));
  };
  return (
    <div className="page course-page" ref={atExercises ? undefined : showTop}>
      <button className="btn ghost back" onClick={onBack}>
        <Icon name="chevron-left" size={18} /> All lessons
      </button>
      <h1>
        Lesson {lesson.number}: {lesson.title}
      </h1>
      <p className="muted" aria-live="polite">
        {readCount(lesson, rows)} of {lesson.cards.length} cards read
      </p>
      <div className="col">
        {lesson.cards.map((c, i) => {
          const key = cardKey(lesson.id, c.id);
          const read = rows.has(key);
          return <ReadCard key={c.id} card={c} position={i + 1} read={read} primary={i === nextCard} onToggle={() => void mark(key, !read)} />;
        })}
      </div>
      {lesson.calibration && (
        <button className="btn calibrate" onClick={() => set({ calibrationOpen: true })}>
          Set up my keyboard (calibration)
        </button>
      )}
      <h2 className="lesson-section" ref={exercises}>
        Exercises
      </h2>
      <div className="col">
        {lesson.exercises.map((ex, i) => (
          <div className="card row lesson-step" key={ex.id}>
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
      <h2 className="lesson-section">Piece</h2>
      <div className="card row lesson-step">
        <div className="grow">
          <b>{song.title}</b> <span className="muted">· {song.composer}</span>
          <div className="muted small">{song.blurb} Score {LESSON_PASS_SCORE} or more to complete the lesson.</div>
        </div>
        <LessonScore row={row('piece')} />
        <button className={`btn${!reading && nextExercise < 0 ? ' primary' : ''}`} onClick={() => practise(builtInScore(song, lesson.piece.variant), { mode: lesson.piece.mode, hands: lesson.piece.hands }, lessonKey(lesson.id, 'piece'))}>
          Play the piece
        </button>
      </div>
    </div>
  );
}
