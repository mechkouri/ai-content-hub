/** Ready-made looks for pictures, drawn with the canvas `filter` property. */
export const IMAGE_FILTERS = [
  'none',
  'grayscale',
  'sepia',
  'warm',
  'cool',
  'vivid',
  'fade',
  'dark',
] as const;
export type ImageFilter = (typeof IMAGE_FILTERS)[number];

const CSS: Record<ImageFilter, string> = {
  none: 'none',
  grayscale: 'grayscale(1)',
  sepia: 'sepia(0.8)',
  warm: 'sepia(0.35) saturate(1.3) hue-rotate(-10deg)',
  cool: 'saturate(1.1) hue-rotate(15deg) brightness(1.03)',
  vivid: 'saturate(1.6) contrast(1.1)',
  fade: 'contrast(0.85) brightness(1.1) saturate(0.8)',
  dark: 'brightness(0.7) contrast(1.1)',
};

/** The canvas filter string for a look, or 'none' for an unknown or missing one. */
export function imageFilterCss(filter: string | undefined): string {
  return filter && Object.hasOwn(CSS, filter) ? CSS[filter as ImageFilter] : 'none';
}

/** The scale that mirrors an element: -1 on a flipped axis, 1 otherwise. */
export function flipScale(flipX?: boolean, flipY?: boolean): [number, number] {
  return [flipX ? -1 : 1, flipY ? -1 : 1];
}
