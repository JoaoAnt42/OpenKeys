// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { COURSE, lessonKey } from '../src/core/learn/course';
import { parseAbcDetailed } from '../src/core/score/abc';
import { songById } from '../src/core/content/songs';
import { OpenKeysDB, getDb, setDb, type LessonRecord } from '../src/core/progress/db';
import { Course, nextLessonIndex } from '../src/ui/screens/Course';

describe('course', () => {
  it('has 7 lessons whose exercises parse and pieces exist', () => {
    expect(COURSE).toHaveLength(7);
    for (const l of COURSE) {
      expect(songById(l.piece.songId)).toBeTruthy();
      for (const ex of l.exercises) {
        const r = parseAbcDetailed(ex.abc);
        expect(r.issues.map((i) => i.message), ex.id).toEqual([]);
        expect(r.score!.notes.length).toBeGreaterThan(0);
        for (const n of r.score!.notes) expect(n.midi).toBeGreaterThanOrEqual(36);
        if (ex.hands === 'L') expect(r.score!.notes.every((n) => n.hand !== 'R'), ex.id).toBe(true);
      }
    }
  });
});

describe('course screen', () => {
  it.each([
    [1, 0],
    [2, 1],
    [3, 1],
  ])('a %i-star row from before scores on the first piece leaves lesson index %i next', (stars, next) => {
    const lessonId = lessonKey(COURSE[0].id, 'piece');

    expect(nextLessonIndex(new Map([[lessonId, { lessonId, stars } as LessonRecord]]))).toBe(next);
  });

  it.each([
    [59, 0],
    [60, 1],
  ])('after a score of %i on the first exercise, exercise index %i is next', async (score, next) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    setDb(new OpenKeysDB('course-' + score));
    const lesson = COURSE[0];
    await getDb().lessons.put({ lessonId: lessonKey(lesson.id, lesson.exercises[0].id), score } as LessonRecord);
    const host = document.createElement('div');
    const root = createRoot(host);
    const buttons = (label: string) => [...host.querySelectorAll('button')].filter((b) => b.textContent === label);
    const click = (label: string) => act(async () => buttons(label)[0].click());

    await act(async () => root.render(createElement(Course)));
    await vi.waitFor(() => expect(buttons('Start')).toHaveLength(1));
    await click('Start');
    for (let card = 1; card < lesson.cards.length; card++) await click('Next card');

    await vi.waitFor(() => expect(buttons('Practise').findIndex((b) => b.classList.contains('primary'))).toBe(next));
    await act(async () => root.unmount());
  });
});
