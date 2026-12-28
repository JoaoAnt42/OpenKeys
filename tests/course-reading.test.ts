// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE, lessonKey, type Lesson } from '../src/core/learn/course';
import { songById } from '../src/core/content/songs';
import { OpenKeysDB, getDb, setDb, type LessonRecord } from '../src/core/progress/db';
import { exportBackup, importBackup } from '../src/core/progress/progress';
import { useApp } from '../src/ui/store';
import { Course } from '../src/ui/screens/Course';

let host: HTMLDivElement;
let root: Root | null = null;

const close = async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
};

const reload = async () => {
  await close();
  useApp.setState({ openLesson: null, toasts: [], calibrationOpen: false });
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root!.render(createElement(Course)));
};

const text = (el: Element | null | undefined) => el?.textContent?.trim();
const lessonNodes = () => [...host.querySelectorAll('.lesson-node')];
const openLesson = async (i: number) => {
  await act(async () => lessonNodes()[i].querySelector('button')!.click());
};

const cardButton = (title: string) => {
  let el = [...host.querySelectorAll('h2, h3, h4')].find((h) => text(h) === title)?.parentElement;
  while (el && el !== host) {
    const found = [...el.querySelectorAll('button')].filter((b) => /^Mark as (read|unread)$/.test(text(b)!));
    if (found.length) return found.length === 1 ? found[0] : undefined;
    el = el.parentElement;
  }
  return undefined;
};

const expectCard = (title: string, label: string) => vi.waitFor(() => expect(text(cardButton(title))).toBe(label));

const press = async (title: string, label: string) => {
  await expectCard(title, label);
  await act(async () => cardButton(title)!.click());
};

const readRow = (lesson: Lesson, i: number) => getDb().lessons.get(lessonKey(lesson.id, 'card-' + lesson.cards[i].id));

const readLine = () => text(host.querySelector('[aria-live]'));

const inkButtons = () => [...host.querySelectorAll('.primary')] as HTMLElement[];

const listLine = (i: number) => [...lessonNodes()[i].querySelectorAll('*')].map(text).find((t) => /^\d+ of \d+ cards? read/.test(t ?? ''));

beforeEach(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(async () => {
  await close();
  vi.restoreAllMocks();
});

describe('read cards', () => {
  it('shows every card at once, then the keyboard set-up, the exercises and the piece', async () => {
    setDb(new OpenKeysDB('reading-page'));
    const lesson = COURSE[0];
    const setUp = 'Set up my keyboard (calibration)';
    const expected = [...lesson.cards.map((c) => c.title), setUp, ...lesson.exercises.map((e) => e.title), songById(lesson.piece.songId)!.title];

    await reload();
    await openLesson(0);
    const shown = [...host.querySelectorAll('h2, h3, h4, b, button')].filter((el) => !el.closest('p') && expected.includes(text(el)!));

    expect(shown.map(text)).toEqual(expected);
    const button = shown.find((el) => text(el) === setUp) as HTMLButtonElement;
    expect(button.classList.contains('primary')).toBe(false);
    await act(async () => button.click());
    expect(useApp.getState().calibrationOpen).toBe(true);
  });

  it('keeps a card read after a reload and a restored backup, until it is marked as unread', async () => {
    setDb(new OpenKeysDB('reading-kept'));
    const lesson = COURSE[0];
    const [first, second] = lesson.cards.map((c) => c.title);

    await reload();
    await openLesson(0);
    expect(readLine()).toBe(`0 of ${lesson.cards.length} cards read`);
    await press(second, 'Mark as read');
    await expectCard(second, 'Mark as unread');
    expect(readLine()).toBe(`1 of ${lesson.cards.length} cards read`);
    expect(await readRow(lesson, 1)).toBeDefined();

    await reload();
    await openLesson(0);
    await expectCard(second, 'Mark as unread');
    expect(text(cardButton(first))).toBe('Mark as read');

    const backup = await exportBackup();
    await close();
    setDb(new OpenKeysDB('reading-restored'));
    await importBackup(backup);
    await reload();
    await openLesson(0);
    await press(second, 'Mark as unread');
    await expectCard(second, 'Mark as read');
    expect(await readRow(lesson, 1)).toBeUndefined();
  });

  it('leaves a card unread and says so when the mark cannot be saved', async () => {
    setDb(new OpenKeysDB('reading-failed'));
    vi.spyOn(getDb().lessons, 'put').mockRejectedValue(new Error('disk full'));
    const title = COURSE[0].cards[0].title;

    await reload();
    await openLesson(0);
    await press(title, 'Mark as read');

    await vi.waitFor(() => expect(useApp.getState().toasts.map((t) => t.text)).toContain('Could not save that.'));
    expect(text(cardButton(title))).toBe('Mark as read');
    expect(await getDb().lessons.count()).toBe(0);
  });

  it('lists the cards read, exercises done and best piece score of each lesson', async () => {
    setDb(new OpenKeysDB('reading-list'));
    const [one, two] = COURSE;
    await getDb().lessons.bulkPut([
      { lessonId: lessonKey(one.id, 'card-' + one.cards[0].id) },
      { lessonId: lessonKey(one.id, 'card-' + one.cards[1].id) },
      { lessonId: lessonKey(one.id, one.exercises[0].id), score: 60 },
      { lessonId: lessonKey(one.id, one.exercises[1].id), score: 59 },
      { lessonId: lessonKey(one.id, 'piece'), score: 84, completedAt: 1 },
    ] as LessonRecord[]);

    await reload();

    await vi.waitFor(() => expect(listLine(0)).toBe(`2 of ${one.cards.length} cards read · 1 of 2 exercises done · Piece 84 / 100`));
    expect(listLine(1)).toBe(`0 of ${two.cards.length} cards read · 0 of 3 exercises done`);
    expect(text(lessonNodes()[0].querySelector('button'))).toBe('Open');
  });

  it.each(['card-' + COURSE[0].cards[0].id, COURSE[0].exercises[0].id, 'piece'])('offers to continue the next lesson once %s is saved', async (part) => {
    setDb(new OpenKeysDB('reading-continue-' + part));
    await reload();
    await vi.waitFor(() => expect(text(inkButtons()[0])).toBe('Start'));

    await getDb().lessons.put({ lessonId: lessonKey(COURSE[0].id, part), score: 10 });
    await reload();

    await vi.waitFor(() => expect(inkButtons().map(text)).toEqual(['Continue']));
  });

  it('points at the first unread card, then the first exercise not done, then the piece', async () => {
    setDb(new OpenKeysDB('reading-ink'));
    const lesson = COURSE[0];
    const save = (parts: string[]) => getDb().lessons.bulkPut(parts.map((part) => ({ lessonId: lessonKey(lesson.id, part), score: 60 })));
    const expectInk = async (button: () => HTMLElement | undefined) => {
      await reload();
      await openLesson(0);
      await vi.waitFor(() => expect(inkButtons()).toEqual([button()]));
    };
    const labelled = (label: string, i = 0) => [...host.querySelectorAll('button')].filter((b) => text(b) === label)[i];

    await expectInk(() => cardButton(lesson.cards[0].title));
    await save(['card-' + lesson.cards[0].id]);
    await expectInk(() => cardButton(lesson.cards[1].title));
    await save(lesson.cards.map((c) => 'card-' + c.id));
    await expectInk(() => labelled('Practise'));
    await save(lesson.exercises.map((ex) => ex.id));
    await expectInk(() => labelled('Play the piece'));
  });

  it('neither finishes a lesson nor moves Next when every card is read, and keeps lessons done before', async () => {
    setDb(new OpenKeysDB('reading-done'));
    const [one, two, three] = COURSE;
    await getDb().lessons.bulkPut([
      { lessonId: lessonKey(one.id, 'piece'), stars: 2 },
      { lessonId: lessonKey(two.id, 'piece'), score: 90, completedAt: 1 },
    ] as LessonRecord[]);

    await reload();
    await openLesson(2);
    for (const card of three.cards) {
      await press(card.title, 'Mark as read');
      await expectCard(card.title, 'Mark as unread');
    }
    await reload();

    await vi.waitFor(() => expect(listLine(2)).toBe(`${three.cards.length} of ${three.cards.length} cards read · 0 of 3 exercises done`));
    const states = lessonNodes().map((n) => [n.classList.contains('done') && 'done', [...n.querySelectorAll('.pill')].some((p) => text(p) === 'Next') && 'next'].filter(Boolean).join(' '));
    expect(states).toEqual(['done', 'done', 'next', '', '', '', '']);
    expect(listLine(0)).toBe(`0 of ${one.cards.length} cards read · 0 of 2 exercises done`);
    expect(listLine(1)).toBe(`0 of ${two.cards.length} cards read · 0 of 3 exercises done · Piece 90 / 100`);
  });
});
