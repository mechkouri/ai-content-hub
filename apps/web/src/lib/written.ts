/** Texts the app already wrote for a page, so coming back does not cost another AI generation. */
const KEEP = 20;

export const writtenKey = (kind: string, url: string, locale: string, keyword = '') =>
  JSON.stringify([kind, url, locale, keyword]);

function parse(text: string | null): Record<string, unknown> {
  try {
    const all = JSON.parse(text ?? '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export const readWritten = (text: string | null, key: string) => parse(text)[key] ?? null;

export function addWritten(text: string | null, key: string, value: unknown) {
  const all = parse(text);
  delete all[key];
  // Keys keep their insertion order, so the first ones are the oldest.
  return Object.fromEntries([...Object.entries(all), [key, value]].slice(-KEEP));
}
