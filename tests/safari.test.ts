import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

describe('the source', () => {
  it('has no regex lookbehind, which Safari before 16.4 cannot parse', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(0);
    expect(Object.keys(sources).filter((path) => /\(\?<[=!]/.test(sources[path]))).toEqual([]);
  });
});
