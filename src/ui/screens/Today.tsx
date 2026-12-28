import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { COURSE, lessonKey } from '../../core/learn/course';
import { lessonDone, lessonRows, nextLessonIndex } from './Course';
import { progressOverview } from '../../core/progress/stats';
import { Icon } from '../components/Icon';

export function Today() {
  const s = useApp((x) => x.settings);
  const go = useApp((x) => x.go);
  const openCourse = useApp((x) => x.openCourse);
  const set = useApp((x) => x.set);
  const update = useApp((x) => x.updateSettings);
  const [course, setCourse] = useState('Short lessons, from first notes to complete pieces.');
  const [minutes, setMinutes] = useState(0);
  const [streak, setStreak] = useState(0);

  useEffect(() => {
    void lessonRows().then(
      (rows) => {
        const lesson = COURSE[nextLessonIndex(rows)];
        setCourse(lessonDone(rows.get(lessonKey(lesson.id, 'piece'))) ? 'Course complete' : `Next: ${lesson.number}. ${lesson.title}`);
      },
      () => {},
    );
    void progressOverview(1).then((p) => {
      setMinutes(p.todayMinutes);
      setStreak(p.streak);
    });
  }, []);

  const goalPct = Math.min(1, minutes / Math.max(1, s.dailyGoalMin));

  return (
    <div className="page">
      {s.onboarded && <h1>Today</h1>}
      {!s.onboarded && (
        <section style={{ marginBottom: 'var(--space-section)' }}>
          <h1 className="display">Learn piano. For free.</h1>
          <p>Duetkeys listens while you play and tells you what went well and what to fix. Everything runs on this device; nothing is uploaded.</p>
          <p>
            <b>First, how will you play?</b> With a keyboard nearby, the microphone works right away. A USB cable (MIDI) is the most accurate. No instrument? Use the computer keys.
          </p>
          <div className="row">
            <button
              className="btn primary big"
              onClick={() => {
                update({ inputSource: 'mic' });
                set({ calibrationOpen: true });
              }}
            >
              <Icon name="mic" /> Microphone
            </button>
            <button
              className="btn big"
              onClick={() => {
                update({ inputSource: 'midi' });
                set({ calibrationOpen: true });
              }}
            >
              <Icon name="piano" /> USB / MIDI
            </button>
            <button
              className="btn big"
              onClick={() => {
                update({ inputSource: 'virtual', onboarded: true });
                openCourse();
              }}
            >
              <Icon name="keyboard" /> No instrument
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 'var(--space-lg)' }}>
            <a href={`${import.meta.env.BASE_URL}learn-piano-free/`}>How Duetkeys works</a> ·{' '}
            <a href={`${import.meta.env.BASE_URL}alternatives/`}>How it compares with other piano apps</a>
          </p>
        </section>
      )}
      <section className="card" style={{ marginBottom: 'var(--space-sm)' }}>
        <h3>Daily goal</h3>
        <div className="big-number">
          {Math.round(minutes)} / {s.dailyGoalMin} min
        </div>
        <div className="progress" style={{ margin: '10px 0' }} aria-label="Daily goal progress">
          <div style={{ width: `${goalPct * 100}%`, background: goalPct >= 1 ? 'var(--good)' : undefined }} />
        </div>
        <div className="muted">{streak > 0 ? `${streak}-day streak` : 'Start a streak today'}</div>
      </section>
      <div className="grid">
        <section className="card">
          <h3>Library</h3>
          <p className="muted">Built-in songs and the music you import.</p>
          <button className="btn" onClick={() => go('library')}>
            Open library
          </button>
        </section>
        <section className="card">
          <h3>Course</h3>
          <p className="muted">{course}</p>
          <button className={`btn${s.onboarded ? ' primary' : ''}`} onClick={openCourse}>
            Open course
          </button>
        </section>
        <section className="card">
          <h3>Drills</h3>
          <p className="muted">Scales, chords, sight-reading, rhythm and ear training.</p>
          <button className="btn" onClick={() => go('drills')}>
            Open drills
          </button>
        </section>
      </div>
    </div>
  );
}
