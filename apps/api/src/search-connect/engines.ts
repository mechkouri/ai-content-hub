/** Reading the answers of Bing Webmaster and Google Search Console. Pure code. */

export interface SearchRow {
  query: string;
  clicks: number;
  impressions: number;
  position: number;
}

const round = (n: number) => Math.round(n * 10) / 10;
const count = (n: unknown) => (typeof n === 'number' && n > 0 ? n : 0);

interface BingLine {
  Query?: unknown;
  Clicks?: unknown;
  Impressions?: unknown;
  AvgImpressionPosition?: unknown;
}

/** Bing gives one line per search per week. */
export function bingRows(body: unknown): SearchRow[] {
  const lines = (body as { d?: BingLine[] } | null)?.d;
  const all = new Map<string, { clicks: number; impressions: number; placed: number }>();
  for (const l of Array.isArray(lines) ? lines : []) {
    if (typeof l.Query !== 'string' || !l.Query.trim()) continue;
    const sum = all.get(l.Query) ?? { clicks: 0, impressions: 0, placed: 0 };
    sum.clicks += count(l.Clicks);
    sum.impressions += count(l.Impressions);
    sum.placed += count(l.AvgImpressionPosition) * count(l.Impressions);
    all.set(l.Query, sum);
  }
  return [...all].map(([query, s]) => ({
    query,
    clicks: s.clicks,
    impressions: s.impressions,
    position: s.impressions ? round(s.placed / s.impressions) : 0,
  }));
}

export function googleRows(body: unknown): SearchRow[] {
  const rows = (body as { rows?: Record<string, unknown>[] } | null)?.rows;
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    query: String((r.keys as unknown[])?.[0] ?? ''),
    clicks: count(r.clicks),
    impressions: count(r.impressions),
    position: round(count(r.position)),
  }));
}

export interface PageRow {
  page: string;
  clicks: number;
  impressions: number;
  position: number;
}

/** Google's answer when asked by page: one line per address. */
export function googlePages(body: unknown): PageRow[] {
  const rows = (body as { rows?: Record<string, unknown>[] } | null)?.rows;
  return (Array.isArray(rows) ? rows : [])
    .map((r) => ({
      page: String((r.keys as unknown[])?.[0] ?? ''),
      clicks: count(r.clicks),
      impressions: count(r.impressions),
      position: round(count(r.position)),
    }))
    .filter((r) => r.page);
}

const host = (site: string) => {
  const s = site.trim().replace(/^sc-domain:/, '');
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** The connected account may hold several sites: the one matching the website typed, or the only one. */
export function pickSite(sites: string[], website?: string): string | null {
  const wanted = website ? host(website) : '';
  if (wanted) return sites.find((s) => host(s) === wanted) ?? null;
  return sites.length === 1 ? sites[0]! : null;
}
