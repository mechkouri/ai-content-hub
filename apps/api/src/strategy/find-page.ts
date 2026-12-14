/** Which page of a website a search is about, judged from the page addresses in its sitemap. */

const SMALL = new Set(
  'de des du la le les un une et en au aux pour par sur dans avec sans the of and for to in a an on with'.split(
    ' ',
  ),
);

export const words = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !SMALL.has(w));

const path = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return '';
  }
};

/** The address holding most of the search's words (at least two in three), the shortest one first. */
export function findPage(query: string, urls: string[]): string | null {
  const wanted = words(query);
  if (!wanted.length) return null;
  let best: { url: string; found: number; length: number } | null = null;
  for (const url of urls) {
    const have = new Set(words(path(url)));
    const found = wanted.filter((w) => have.has(w)).length;
    if (found / wanted.length < 2 / 3) continue;
    const length = have.size;
    if (!best || found > best.found || (found === best.found && length < best.length)) {
      best = { url, found, length };
    }
  }
  return best?.url ?? null;
}

export function sitemapUrls(xml: string): { pages: string[]; maps: string[] } {
  const found = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) =>
    m[1].replace(/&amp;/g, '&'),
  );
  const index = /<sitemapindex/i.test(xml);
  return { pages: index ? [] : found, maps: index ? found : [] };
}
