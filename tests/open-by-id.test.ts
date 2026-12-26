// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Score } from '../src/core/types';
import { loadScore } from '../src/core/progress/library';
import * as open from '../src/ui/learn/open';
import { useApp } from '../src/ui/store';

vi.mock('../src/core/progress/library', () => ({ loadScore: vi.fn() }));

const { openById } = open;
const backToPiece = () => (open as { backToPiece?: () => void }).backToPiece?.();

const loads = new Map<string, () => void>();
const finish = (id: string) => loads.get(id)!();
const openPiece = () => useApp.getState().score?.id;

describe('openById with a slow load', () => {
  beforeEach(() => {
    useApp.setState({ screen: 'library', score: null });
    vi.mocked(loadScore).mockImplementation((id) => new Promise((resolve) => loads.set(id, () => resolve({ id, notes: [] } as unknown as Score))));
  });

  it.each([
    { when: 'the first load ends last', order: ['second', 'first'] },
    { when: 'the first load ends first', order: ['first', 'second'] },
  ])('keeps the second choice open when $when', async ({ order }) => {
    const opened = [openById('first'), openById('second')];
    for (const id of order) {
      finish(id);
      await opened[id === 'first' ? 0 : 1];
    }

    expect(openPiece()).toBe('second');
    expect(useApp.getState().screen).toBe('practice');
  });

  it('keeps the open piece when it is chosen again while another one loads', async () => {
    useApp.setState({ screen: 'practice', score: { id: 'open', notes: [] } as unknown as Score });
    const opened = openById('first');
    backToPiece();
    finish('first');
    await opened;

    expect(openPiece()).toBe('open');
  });

  it('does not pull the user back when the load ends after they went to another screen', async () => {
    const opened = openById('first');
    useApp.getState().go('settings');
    finish('first');
    await opened;

    expect(useApp.getState().screen).toBe('settings');
  });
});
