/** Texts the app already wrote for a page, so coming back does not cost another AI generation. */
const KEEP = 20;

/** The app's language is not part of it: the text is in the page's language, whatever the screen speaks. */
export const writtenKey = (kind: string, url: string, keyword = '') =>
  JSON.stringify([kind, url, keyword]);

function parse(text: string | null): Record<string, unknown> {
  try {
    const all = JSON.parse(text ?? '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export function readWritten(text: string | null, key: string) {
  const all = parse(text);
  if (key in all) return all[key];
  // Entries saved earlier carry the app's language third.
  const old = Object.keys(all)
    .reverse()
    .find((k) => k.startsWith('[') && JSON.stringify(JSON.parse(k).toSpliced(2, 1)) === key);
  return old ? all[old] : null;
}

export function addWritten(text: string | null, key: string, value: unknown) {
  const all = parse(text);
  delete all[key];
  // Keys keep their insertion order, so the first ones are the oldest.
  return Object.fromEntries([...Object.entries(all), [key, value]].slice(-KEEP));
}
