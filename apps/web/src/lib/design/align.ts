/** Lining up elements on the page, like the align tools of a design editor. */
export const ALIGN_MODES = [
  'left',
  'centerH',
  'right',
  'top',
  'centerV',
  'bottom',
  'spreadH',
  'spreadV',
] as const;
export type AlignMode = (typeof ALIGN_MODES)[number];

export interface Boxed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  locked?: boolean;
}

/**
 * The new top-left corner of every element that must move. One element is lined up with the page; several are
 * lined up with each other (the box around them all). "Spread" evens out the gaps between three or more.
 * Locked elements never move, and elements that are already in place are left out of the result.
 */
export function alignElements(
  els: Boxed[],
  mode: AlignMode,
  page: { w: number; h: number },
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  if (els.length === 0) return out;
  const frame =
    els.length === 1
      ? { x: 0, y: 0, w: page.w, h: page.h }
      : {
          x: Math.min(...els.map((e) => e.x)),
          y: Math.min(...els.map((e) => e.y)),
          w: Math.max(...els.map((e) => e.x + e.w)) - Math.min(...els.map((e) => e.x)),
          h: Math.max(...els.map((e) => e.y + e.h)) - Math.min(...els.map((e) => e.y)),
        };
  const put = (e: Boxed, x: number, y: number) => {
    if (e.locked) return;
    const nx = Math.round(x * 100) / 100;
    const ny = Math.round(y * 100) / 100;
    if (nx !== e.x || ny !== e.y) out[e.id] = { x: nx, y: ny };
  };

  if (mode === 'spreadH' || mode === 'spreadV') {
    if (els.length < 3) return out;
    const horiz = mode === 'spreadH';
    const sorted = [...els].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
    const size = (e: Boxed) => (horiz ? e.w : e.h);
    const total = sorted.reduce((n, e) => n + size(e), 0);
    const gap = ((horiz ? frame.w : frame.h) - total) / (sorted.length - 1);
    let at = horiz ? frame.x : frame.y;
    for (const e of sorted) {
      if (horiz) put(e, at, e.y);
      else put(e, e.x, at);
      at += size(e) + gap;
    }
    return out;
  }

  for (const e of els) {
    if (mode === 'left') put(e, frame.x, e.y);
    else if (mode === 'centerH') put(e, frame.x + (frame.w - e.w) / 2, e.y);
    else if (mode === 'right') put(e, frame.x + frame.w - e.w, e.y);
    else if (mode === 'top') put(e, e.x, frame.y);
    else if (mode === 'centerV') put(e, e.x, frame.y + (frame.h - e.h) / 2);
    else put(e, e.x, frame.y + frame.h - e.h);
  }
  return out;
}
