/** One report from what the app already holds: the search files, the website check and the plan. No new numbers. */
import { searchAdvice, SearchRow } from './search-data';
import type { SeoPlan, SiteReport } from './seo-plan';

/** Every website check, each with its own advice on how to fix it. */
export const HOW_IDS = [
  'indexable',
  'snippet',
  'https',
  'title',
  'meta',
  'h1',
  'mobile',
  'words',
  'h2',
  'alt',
  'schema',
  'lang',
  'social',
  'canonical',
  'questions',
  'dated',
] as const;

export interface EngineList {
  engine: 'google' | 'bing';
  at: string;
  rows: SearchRow[];
  /** Searches whose page was already changed. */
  changed?: string[];
}

export interface SavedSite {
  report: SiteReport;
  at: string;
}

export const siteKey = (orgId: string) => `aich.siteReport.${orgId}`;

export function readSavedSite(text: string | null): SavedSite | null {
  try {
    const saved = JSON.parse(text ?? 'null');
    const r = saved?.report;
    return Array.isArray(r?.problems) && Array.isArray(r?.pages) ? saved : null;
  } catch {
    return null;
  }
}

const NEXT_ARTICLES = 5;

export function buildReport(data: {
  lists: EngineList[];
  site: SavedSite | null;
  plan: SeoPlan | null;
}) {
  const searches = data.lists
    .filter((l) => l.rows.length)
    .map((l) => {
      const advice = searchAdvice(l.rows);
      const done = new Set(l.changed ?? []);
      const open = (rows: SearchRow[]) => rows.filter((r) => !done.has(r.query));
      return {
        engine: l.engine,
        at: l.at,
        clicks: advice.clicks,
        impressions: advice.impressions,
        unclicked: open(advice.unclicked),
        close: open(advice.close),
      };
    });
  return {
    searches,
    site: data.site,
    strategies: data.plan?.strategies ?? [],
    gaps: data.plan?.gaps ?? [],
    articles: data.plan?.articles.slice(0, NEXT_ARTICLES) ?? [],
    empty: !searches.length && !data.site && !data.plan,
  };
}
