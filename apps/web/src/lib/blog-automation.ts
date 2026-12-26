/** Rows of the article calendar made from the ideas of the blog plan: one article on each day of an interval. */
const MAX_ROWS = 60;
const DAY = 86_400_000;

interface Idea {
  title: string;
  keyword: string;
  why: string;
  outline: string[];
  priority: number;
  covered: boolean;
}

// Callers pass richer ideas: the callback gets back exactly what it was given.

export interface PlanRow {
  title: string;
  instructions: string;
  keyword: string;
  date: string;
  autoApprove?: boolean;
  cover?: boolean;
  /** Posts announcing the article. */
  social?: SocialKind[];
}

export type SocialKind = 'FACEBOOK' | 'LINKEDIN' | 'INSTAGRAM';

/** Tomorrow's date (YYYY-MM-DD) by the clock in UTC, the day the first article is written. */
export const tomorrow = (now: Date) => new Date(now.getTime() + DAY).toISOString().slice(0, 10);

const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export function planRows<T extends Idea>(
  ideas: T[],
  opts: {
    start: string;
    everyDays: number;
    autoApprove: boolean;
    cover?: boolean;
    social?: SocialKind[];
    written: (idea: T) => unknown;
    max?: number;
  },
): PlanRow[] {
  const todo = ideas
    .map((idea, order) => ({ idea, order }))
    .filter(({ idea }) => !idea.covered && !opts.written(idea))
    .sort((a, b) => a.idea.priority - b.idea.priority || a.order - b.order)
    .slice(0, Math.min(opts.max ?? MAX_ROWS, MAX_ROWS));
  return todo.map(({ idea }, i) => ({
    title: idea.title.slice(0, 150),
    keyword: idea.keyword.slice(0, 80),
    instructions: [idea.why, idea.outline.length ? `Sections: ${idea.outline.join('; ')}.` : '']
      .filter(Boolean)
      .join(' ')
      .slice(0, 500),
    date: addDays(opts.start, i * opts.everyDays),
    ...(opts.autoApprove ? { autoApprove: true } : {}),
    ...(opts.cover ? { cover: true } : {}),
    ...(opts.social?.length ? { social: opts.social } : {}),
  }));
}
