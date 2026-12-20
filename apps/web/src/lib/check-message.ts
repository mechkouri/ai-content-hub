/** Checks whose goal is "none": when they pass, "0 sentences repeat…" reads badly, so they have their own words. */
const GOAL_NONE = new Set(['heading-length', 'heading-unique', 'repeated-ideas']);

export function messageKey(c: {
  id: string;
  ok: boolean;
  params?: Record<string, number | string>;
}): string {
  return c.ok && GOAL_NONE.has(c.id) && Number(c.params?.n) === 0
    ? `seo.${c.id}.none`
    : `seo.${c.id}`;
}
