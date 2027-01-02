/** Shapes that are drawn as a closed polygon inside their box. */
export const POLYGON_SHAPES = ['triangle', 'diamond', 'star', 'arrow'] as const;
export type PolygonShape = (typeof POLYGON_SHAPES)[number];
export type Point = [number, number];

/** Corner points of a polygon shape scaled to fit a w × h box, or null when the shape is not a polygon. */
export function polygonPoints(shape: string, w: number, h: number): Point[] | null {
  const p = (pts: Point[]): Point[] => pts.map(([x, y]) => [x * w, y * h]);
  switch (shape) {
    case 'triangle':
      return p([
        [0.5, 0],
        [1, 1],
        [0, 1],
      ]);
    case 'diamond':
      return p([
        [0.5, 0],
        [1, 0.5],
        [0.5, 1],
        [0, 0.5],
      ]);
    case 'arrow':
      return p([
        [0, 0.3],
        [0.55, 0.3],
        [0.55, 0],
        [1, 0.5],
        [0.55, 1],
        [0.55, 0.7],
        [0, 0.7],
      ]);
    case 'star': {
      const out: Point[] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.5 : 0.2;
        const a = (Math.PI * i) / 5 - Math.PI / 2;
        out.push([(0.5 + r * Math.cos(a)) * w, (0.5 + r * Math.sin(a)) * h]);
      }
      return out;
    }
    default:
      return null;
  }
}

/**
 * A heart as bezier segments: the first entry is the start point [x, y],
 * each later entry is [c1x, c1y, c2x, c2y, x, y].
 */
export function heartPath(w: number, h: number): number[][] {
  const X = (v: number) => v * w;
  const Y = (v: number) => v * h;
  return [
    [X(0.5), Y(0.95)],
    [X(0.1), Y(0.62), X(0), Y(0.4), X(0), Y(0.27)],
    [X(0), Y(0.1), X(0.14), Y(0), X(0.27), Y(0)],
    [X(0.38), Y(0), X(0.47), Y(0.07), X(0.5), Y(0.2)],
    [X(0.53), Y(0.07), X(0.62), Y(0), X(0.73), Y(0)],
    [X(0.86), Y(0), X(1), Y(0.1), X(1), Y(0.27)],
    [X(1), Y(0.4), X(0.9), Y(0.62), X(0.5), Y(0.95)],
  ];
}
