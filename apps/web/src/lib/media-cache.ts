/**
 * Pictures never change once uploaded, so each one is downloaded once per visit and shared by every place that shows it.
 * The oldest are forgotten past a limit, so a long session does not keep every picture in memory.
 */
export function createMediaCache(
  load: (path: string) => Promise<Blob>,
  makeUrl: (blob: Blob) => string,
  revoke: (url: string) => void,
  max = 150,
) {
  const kept = new Map<string, Promise<string>>();

  function get(path: string): Promise<string> {
    const found = kept.get(path);
    if (found) {
      // Most recently used goes last, so the oldest is first in line to be forgotten.
      kept.delete(path);
      kept.set(path, found);
      return found;
    }
    const url = load(path).then(makeUrl);
    kept.set(path, url);
    url.catch(() => kept.get(path) === url && kept.delete(path));
    while (kept.size > max) {
      const [oldest, gone] = kept.entries().next().value as [string, Promise<string>];
      kept.delete(oldest);
      gone.then(revoke, () => undefined);
    }
    return url;
  }

  return { get };
}
