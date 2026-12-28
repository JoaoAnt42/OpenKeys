// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE, lessonKey } from '../src/core/learn/course';
import { OpenKeysDB, getDb, setDb } from '../src/core/progress/db';
import { Today } from '../src/ui/screens/Today';
import { useApp } from '../src/ui/store';
import { reviewRow } from './helpers';

let host: HTMLElement;
let root: Root;

const headings = () => [...host.querySelectorAll('.card h3')].map((h) => h.textContent);
const card = (heading: string) => [...host.querySelectorAll('.card')].find((c) => c.querySelector('h3')?.textContent === heading);
const buttons = (label: string) => [...host.querySelectorAll('button')].filter((b) => b.textContent!.trim() === label);

const showHomepage = () => act(async () => root.render(createElement(Today)));

describe('homepage', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    setDb(new OpenKeysDB('today-' + Math.random()));
    useApp.setState(useApp.getInitialState(), true);
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.restoreAllMocks();
  });

  it('offers one card each for Library, Course and Drills, and its button opens that screen', async () => {
    await showHomepage();

    for (const [heading, label, screen] of [
      ['Library', 'Open library', 'library'],
      ['Course', 'Open course', 'course'],
      ['Drills', 'Open drills', 'drills'],
    ] as const) {
      expect(buttons(label), label).toHaveLength(1);
      expect(buttons(label)[0].closest('.card')?.querySelector('h3')?.textContent).toBe(heading);
      await act(async () => buttons(label)[0].click());
      expect(useApp.getState().screen).toBe(screen);
    }
  });

  it('opens the course list, also with a lesson left open', async () => {
    useApp.setState({ openLesson: COURSE[2].id });
    await showHomepage();

    await act(async () => buttons('Open course')[0].click());

    expect(useApp.getState().openLesson).toBeNull();
  });

  it.each([
    [false, []],
    [true, ['Open course']],
  ])('with onboarded %s, the ink buttons of the cards are %j', async (onboarded, ink) => {
    useApp.setState({ settings: { ...useApp.getState().settings, onboarded } });
    await showHomepage();

    expect([...host.querySelectorAll('.card .primary')].map((b) => b.textContent)).toEqual(ink);
  });

  it('shows no Review, Continue or Next lesson card, also with an old last piece and old reviews saved', async () => {
    await getDb().kv.put({ key: 'lastPiece', value: 'builtin-ode-R' });
    await getDb().table('reviews').put(reviewRow('builtin-ode-R'));

    await showHomepage();
    await vi.waitFor(() => expect(card('Course')?.textContent).toContain('Next: 1.'));

    expect(headings()).toEqual(['Daily goal', 'Library', 'Course', 'Drills']);
  });

  it.each([
    ['names the first lesson not done, also with a later one done', [0, 2], COURSE[1].title],
    ['says the course is complete once every lesson is done', COURSE.map((_, i) => i), 'Course complete'],
  ])('the Course card %s', async (_name, done, text) => {
    await getDb().lessons.bulkPut(done.map((i) => ({ lessonId: lessonKey(COURSE[i].id, 'piece'), score: 90, completedAt: 1 })));

    await showHomepage();

    await vi.waitFor(() => expect(card('Course')?.textContent ?? '').toContain(text));
  });

  it('keeps the Course card and its button when saved progress cannot be read', async () => {
    const read = vi.spyOn(getDb().lessons, 'toArray').mockRejectedValue(new Error('read failed'));

    await showHomepage();

    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    expect(buttons('Open course').map((b) => b.closest('.card'))).toEqual([card('Course')]);
  });
});
