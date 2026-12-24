export {};

const lib = require('../../web/src/lib/draft-history') as {
  MAX_HISTORY: number;
  remember: <T>(history: T[], current: T) => T[];
  goBack: <T>(history: T[]) => { draft: T; history: T[] } | null;
};

describe('undoing changes the AI made to a draft', () => {
  it('remembers the draft as it was before a change, newest last', () => {
    expect(lib.remember(['a'], 'b')).toEqual(['a', 'b']);
  });

  it('does not remember the same draft twice in a row', () => {
    const a = { x: 1 };
    expect(lib.remember([a], a)).toEqual([a]);
    expect(lib.remember([a], { x: 1 })).toEqual([a]);
  });

  it('keeps only the latest few', () => {
    let h: number[] = [];
    for (let i = 0; i < lib.MAX_HISTORY + 5; i++) h = lib.remember(h, i);
    expect(h).toHaveLength(lib.MAX_HISTORY);
    expect(h[h.length - 1]).toBe(lib.MAX_HISTORY + 4);
  });

  it('goes back one step at a time and says when there is nothing to go back to', () => {
    expect(lib.goBack([])).toBeNull();
    const out = lib.goBack(['a', 'b'])!;
    expect(out.draft).toBe('b');
    expect(out.history).toEqual(['a']);
  });

  it('never changes the list it is given', () => {
    const h = ['a', 'b'];
    lib.remember(h, 'c');
    lib.goBack(h);
    expect(h).toEqual(['a', 'b']);
  });
});
