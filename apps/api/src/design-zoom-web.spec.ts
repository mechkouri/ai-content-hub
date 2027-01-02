/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { ZOOM_STEPS, zoomIn, zoomOut, zoomLabel } = require('../../web/src/lib/design/zoom') as {
  ZOOM_STEPS: readonly number[];
  zoomIn: (z: number) => number;
  zoomOut: (z: number) => number;
  zoomLabel: (z: number) => string;
};

describe('editor zoom', () => {
  it('steps up and down through the levels', () => {
    expect(zoomIn(1)).toBe(1.5);
    expect(zoomOut(1)).toBe(0.75);
    expect(zoomOut(0.75)).toBe(0.5);
  });
  it('stops at both ends', () => {
    const max = ZOOM_STEPS[ZOOM_STEPS.length - 1];
    expect(zoomIn(max)).toBe(max);
    expect(zoomOut(ZOOM_STEPS[0])).toBe(ZOOM_STEPS[0]);
  });
  it('snaps a value between levels to the nearest one first', () => {
    expect(zoomIn(1.4)).toBe(2);
    expect(zoomOut(1.4)).toBe(1);
  });
  it('shows a percentage', () => {
    expect(zoomLabel(1)).toBe('100%');
    expect(zoomLabel(0.75)).toBe('75%');
  });
});
