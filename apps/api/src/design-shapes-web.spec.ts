/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { polygonPoints, POLYGON_SHAPES, heartPath } = require('../../web/src/lib/design/shapes') as {
  polygonPoints: (shape: string, w: number, h: number) => [number, number][] | null;
  POLYGON_SHAPES: string[];
  heartPath: (w: number, h: number) => number[][];
};

describe('design shapes', () => {
  const counts: Record<string, number> = { triangle: 3, diamond: 4, star: 10, arrow: 7 };

  it.each(Object.entries(counts))('%s has %i corners', (shape, n) => {
    expect(polygonPoints(shape, 200, 100)).toHaveLength(n);
  });

  it.each(Object.keys(counts))('%s stays inside its box at any size', (shape) => {
    for (const [w, h] of [
      [200, 100],
      [50, 400],
      [12, 12],
    ]) {
      for (const [x, y] of polygonPoints(shape, w, h) ?? []) {
        expect(x).toBeGreaterThanOrEqual(-0.001);
        expect(x).toBeLessThanOrEqual(w + 0.001);
        expect(y).toBeGreaterThanOrEqual(-0.001);
        expect(y).toBeLessThanOrEqual(h + 0.001);
      }
    }
  });

  it('returns null for shapes that are not polygons', () => {
    expect(polygonPoints('rect', 10, 10)).toBeNull();
    expect(polygonPoints('heart', 10, 10)).toBeNull();
  });

  it('lists every polygon shape', () => {
    expect([...POLYGON_SHAPES].sort()).toEqual(['arrow', 'diamond', 'star', 'triangle']);
  });

  it('draws a heart from bezier segments inside the box', () => {
    const segs = heartPath(100, 100);
    expect(segs.length).toBeGreaterThan(2);
    for (const s of segs)
      for (let i = 0; i < s.length; i += 2) {
        expect(s[i]).toBeGreaterThanOrEqual(-0.001);
        expect(s[i]).toBeLessThanOrEqual(100.001);
      }
  });
});
