/** The angles a platform's extra posts take, in order; the first post of each platform has none. */
export const POST_ANGLES = ['tip', 'question', 'myth', 'story', 'checklist', 'offer'] as const;
export type PostAngle = (typeof POST_ANGLES)[number];

/** How many posts one platform can get from one document. */
export const POSTS_PER_PLATFORM = [1, 3, 5];

export interface PlannedPost {
  kind: string;
  angle?: PostAngle;
}

/**
 * What to write: each chosen platform gets `perPlatform` posts (1 to 5), each after the first with its own angle so they
 * do not repeat one another. A website article is always a single one.
 */
export function postPlan(kinds: string[], perPlatform: number): PlannedPost[] {
  const count = Math.min(5, Math.max(1, Math.round(perPlatform) || 1));
  return kinds.flatMap((kind) =>
    kind === 'ARTICLE'
      ? [{ kind }]
      : Array.from({ length: count }, (_, i) =>
          i === 0 ? { kind } : { kind, angle: POST_ANGLES[i - 1] },
        ),
  );
}
