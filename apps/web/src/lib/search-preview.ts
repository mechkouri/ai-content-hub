/** Roughly what a search page shows of a result: it cuts long texts and writes the address as a path. */
export function cutForSearch(text: string, max: number) {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > max / 2 ? head.slice(0, space) : head).trimEnd()}…`;
}

export function searchAddress(url: string) {
  try {
    const { hostname, pathname } = new URL(url);
    const parts = decodeURIComponent(pathname).split('/').filter(Boolean);
    return [hostname.replace(/^www\./, ''), ...parts].join(' › ');
  } catch {
    return url;
  }
}
