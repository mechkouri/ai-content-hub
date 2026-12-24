/** The last few versions of a draft before an AI change, so one click can bring the earlier text back. */
export const MAX_HISTORY = 10;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The history with the draft as it was just before a change added at the end. Never changes the list it is given. */
export function remember<T>(history: T[], current: T): T[] {
  if (history.length && same(history[history.length - 1], current)) return history;
  return [...history, current].slice(-MAX_HISTORY);
}

/** The draft to go back to and what is left of the history, or null when there is nothing to go back to. */
export function goBack<T>(history: T[]): { draft: T; history: T[] } | null {
  if (!history.length) return null;
  return { draft: history[history.length - 1], history: history.slice(0, -1) };
}
