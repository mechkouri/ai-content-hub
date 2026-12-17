/** Takes out the sentences that hold a detail the business never confirmed, so a person does not have to hunt for them. */

const westernDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16));

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function holds(sentence: string, values: string[]): boolean {
  const text = westernDigits(sentence).toLowerCase();
  // numbers inside a link or an email address belong to the address, not to the sentence
  const words = text.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/g, ' ');
  return values.some((value) => {
    const v = westernDigits(value).toLowerCase();
    if (!/^\d+(?:[.,:]\d+)*$/.test(v)) return text.includes(v);
    return new RegExp(`(?<!\\d|\\d[.,:])${escaped(v)}(?!\\d|[.,:]\\d)`).test(words);
  });
}

/** Tables and pictures are kept as they are: half a table is worse than a flagged one. */
const FIXED = /^\s*(\||!\[)/;
const LIST_MARK = /^(\s*(?:[-•*]|\d{1,2}[.)]|#{1,6})\s+)(.*)$/;

export function removeFlagged<T>(content: T, values: string[]): { content: T; removed: number } {
  let removed = 0;

  const text = (value: string): string => {
    let gone = 0;
    const lines: string[] = [];
    for (const line of value.split('\n')) {
      if (FIXED.test(line)) {
        lines.push(line);
        continue;
      }
      const [, mark = '', rest = line] = LIST_MARK.exec(line) ?? [];
      const sentences = rest.split(/(?<=[.!?؟。])\s+/);
      const kept = sentences.filter((s) => !holds(s, values));
      if (kept.length === sentences.length) lines.push(line);
      else {
        gone += sentences.length - kept.length;
        if (kept.length) lines.push(mark + kept.join(' '));
      }
    }
    const out = lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    // an emptied title or caption could not be saved, so it stays for the person to rewrite
    if (!gone || !out) return value;
    removed += gone;
    return out;
  };

  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, k === 'slug' ? v : walk(v)]),
      );
    }
    return value;
  };

  const next = walk(content) as T;
  return { content: next, removed };
}
