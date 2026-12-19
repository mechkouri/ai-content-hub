/** Minutes to read a text of this many words, at about 200 words a minute (never less than one). */
export function readingMinutes(words: number): number {
  return Number.isFinite(words) && words > 0 ? Math.max(1, Math.ceil(words / 200)) : 1;
}
