/** Zoom levels of the editor page; 1 is "fit the screen". */
export const ZOOM_STEPS = [0.5, 0.75, 1, 1.5, 2, 3, 4] as const;

const nearest = (z: number) => {
  let best = 0;
  for (let i = 1; i < ZOOM_STEPS.length; i++) {
    if (Math.abs(ZOOM_STEPS[i] - z) < Math.abs(ZOOM_STEPS[best] - z)) best = i;
  }
  return best;
};

/** The next level up; stays at the largest. */
export const zoomIn = (z: number): number =>
  ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, nearest(z) + 1)];

/** The next level down; stays at the smallest. */
export const zoomOut = (z: number): number => ZOOM_STEPS[Math.max(0, nearest(z) - 1)];

export const zoomLabel = (z: number): string => `${Math.round(z * 100)}%`;
