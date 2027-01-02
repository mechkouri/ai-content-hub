/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { alignElements } = require('../../web/src/lib/design/align') as {
  alignElements: (
    els: { id: string; x: number; y: number; w: number; h: number; locked?: boolean }[],
    mode: string,
    page: { w: number; h: number },
  ) => Record<string, { x: number; y: number }>;
};

const page = { w: 1000, h: 800 };
const a = { id: 'a', x: 100, y: 50, w: 200, h: 100 };
const b = { id: 'b', x: 500, y: 300, w: 100, h: 200 };

describe('align elements', () => {
  it('lines one element up with the page', () => {
    expect(alignElements([a], 'centerH', page)).toEqual({ a: { x: 400, y: 50 } });
    expect(alignElements([a], 'right', page)).toEqual({ a: { x: 800, y: 50 } });
    expect(alignElements([a], 'bottom', page)).toEqual({ a: { x: 100, y: 700 } });
    expect(alignElements([a], 'centerV', page)).toEqual({ a: { x: 100, y: 350 } });
  });

  it('lines several up with the box around them', () => {
    expect(alignElements([a, b], 'left', page)).toEqual({ b: { x: 100, y: 300 } });
    expect(alignElements([a, b], 'right', page)).toEqual({ a: { x: 400, y: 50 } });
    expect(alignElements([a, b], 'top', page)).toEqual({ b: { x: 500, y: 50 } });
    expect(alignElements([a, b], 'centerH', page)).toEqual({
      a: { x: 250, y: 50 },
      b: { x: 300, y: 300 },
    });
  });

  it('never moves a locked element', () => {
    expect(alignElements([a, { ...b, locked: true }], 'left', page)).toEqual({});
  });

  it('spreads three elements with equal gaps, and needs three', () => {
    const c = { id: 'c', x: 900, y: 0, w: 100, h: 50 };
    const out = alignElements([a, b, c], 'spreadH', page);
    // widths 200+100+100 = 400 inside 100..1000 (900): gap 250
    expect(out).toEqual({ b: { x: 550, y: 300 } });
    expect(alignElements([a, b], 'spreadH', page)).toEqual({});
  });

  it('does nothing for no elements', () => {
    expect(alignElements([], 'left', page)).toEqual({});
  });
});
