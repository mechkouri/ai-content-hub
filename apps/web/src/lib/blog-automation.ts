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
  /** UTC time of day (HH:MM) the article is written. */
  time?: string;
}

export type SocialKind = 'FACEBOOK' | 'LINKEDIN' | 'INSTAGRAM';

/** Tomorrow's date (YYYY-MM-DD) by the clock in UTC, the day the first article is written. */
export const tomorrow = (now: Date) => new Date(now.getTime() + DAY).toISOString().slice(0, 10);

/**
 * The server works in UTC. A local day and time (from the clock of the person's browser, whose offset in
 * minutes is what `Date.getTimezoneOffset()` gives) becomes the UTC date and time of the same moment.
 */
export function utcSlot(
  date: string,
  localTime: string,
  offsetMinutes: number,
): { date: string; time: string } {
  const [h, m] = localTime.split(':').map(Number);
  const at = new Date(Date.parse(`${date}T00:00:00Z`) + (h! * 60 + m! + offsetMinutes) * 60_000);
  return { date: at.toISOString().slice(0, 10), time: at.toISOString().slice(11, 16) };
}

const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
const nextWeekday = (date: string) => {
  let d = date;
  while (isWeekend(d)) d = addDays(d, 1);
  return d;
};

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
    /** Local time of day (HH:MM) and the browser's offset in minutes; without a time, the server's morning. */
    time?: string;
    offsetMinutes?: number;
    skipWeekends?: boolean;
    written: (idea: T) => unknown;
    max?: number;
  },
): PlanRow[] {
  const todo = ideas
    .map((idea, order) => ({ idea, order }))
    .filter(({ idea }) => !idea.covered && !opts.written(idea))
    .sort((a, b) => a.idea.priority - b.idea.priority || a.order - b.order)
    .slice(0, Math.min(opts.max ?? MAX_ROWS, MAX_ROWS));
  let day = opts.skipWeekends ? nextWeekday(opts.start) : opts.start;
  return todo.map(({ idea }, i) => {
    if (i > 0) {
      day = addDays(day, opts.everyDays);
      if (opts.skipWeekends) day = nextWeekday(day);
    }
    const slot = opts.time ? utcSlot(day, opts.time, opts.offsetMinutes ?? 0) : null;
    return {
      title: idea.title.slice(0, 150),
      keyword: idea.keyword.slice(0, 80),
      instructions: [idea.why, idea.outline.length ? `Sections: ${idea.outline.join('; ')}.` : '']
        .filter(Boolean)
        .join(' ')
        .slice(0, 500),
      date: slot ? slot.date : day,
      ...(slot ? { time: slot.time } : {}),
      ...(opts.autoApprove ? { autoApprove: true } : {}),
      ...(opts.cover === undefined ? {} : { cover: opts.cover }),
      ...(opts.social?.length ? { social: opts.social } : {}),
    };
  });
}
