import { El, Fill, FORMATS, makeShape, TextEl } from './doc';

/** Shrinks the text from `from` towards `to` until it is no taller than `room`. */
export function fitted(
  el: TextEl,
  from: number,
  to: number,
  room: number,
  /** The height a text needs; measured by the browser. */
  fit: (e: TextEl) => number,
) {
  for (let size = from; ; size -= 4) {
    el.size = Math.max(size, to);
    el.h = fit(el);
    if (el.h <= room || el.size === to) break;
  }
  el.h = Math.min(el.h, room);
  return el;
}

export interface SlideAt {
  index: number;
  total: number;
  photoId: string | null;
  cta?: string;
}

/** One bar per slide at the bottom of a tall slide, filled up to this one. */
export function progressBars(
  at: SlideAt,
  rtl: boolean,
  done: { fill: Fill },
  todo: { fill: Fill; opacity: number },
): El[] {
  if (at.total < 2) return [];
  const { w: W, h: H } = FORMATS.portrait;
  const M = 90;
  const gap = 10;
  const w = (W - M * 2 - gap * (at.total - 1)) / at.total;
  return Array.from({ length: at.total }, (_, i) => {
    const x = M + i * (w + gap);
    return makeShape({
      ...(i <= at.index ? { opacity: 1, ...done } : todo),
      x: rtl ? W - x - w : x,
      y: H - 70,
      w,
      h: 8,
      radius: 4,
    });
  });
}
