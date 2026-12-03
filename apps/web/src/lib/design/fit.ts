import type { TextEl } from './doc';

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
