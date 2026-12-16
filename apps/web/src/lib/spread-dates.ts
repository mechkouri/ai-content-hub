import { dayKey } from './calendar';

/** One free day each, starting tomorrow, all at the same local time. */
export function spreadDates(count: number, taken: Date[], time: string, now: Date) {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return [];
  const busy = new Set(taken.map(dayKey));
  const dates: Date[] = [];
  for (let day = 1; dates.length < count; day++) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + day,
      Number(match[1]),
      Number(match[2]),
    );
    if (!busy.has(dayKey(date))) dates.push(date);
  }
  return dates;
}
