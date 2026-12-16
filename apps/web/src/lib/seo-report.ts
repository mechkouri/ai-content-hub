/** One report from what the app already holds: the search files, the website check and the plan. No new numbers. */
import { searchAdvice, SearchRow } from './search-data';
import { SeoPlan, SiteReport, writtenArticle } from './seo-plan';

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
  /** The last check that gave a different result, to show what was fixed since. */
  before?: { report: SiteReport; at: string };
}

const outcome = (r: SiteReport) => JSON.stringify([r.score, r.problems]);

/** Checking again without any change keeps the comparison that is already there. */
export function nextSite(old: SavedSite | null, report: SiteReport, at: string): SavedSite {
  if (!old || old.report.url !== report.url) return { report, at };
  const before =
    outcome(old.report) === outcome(report) ? old.before : { report: old.report, at: old.at };
  return before ? { report, at, before } : { report, at };
}

/** Pages fixed and new problems, counted only on pages that both checks read. */
export function siteChanges(saved: SavedSite | null) {
  if (!saved?.before) return null;
  const { report, before } = saved;
  const read = new Set(report.pages.map((p) => p.url));
  const both = new Set(before.report.pages.map((p) => p.url).filter((url) => read.has(url)));
  const gone = (from: SiteReport, to: SiteReport) =>
    from.problems
      .map((p) => {
        const still = new Set(to.problems.find((q) => q.id === p.id)?.pages);
        return { id: p.id, pages: p.pages.filter((u) => both.has(u) && !still.has(u)).length };
      })
      .filter((p) => p.pages > 0);
  return {
    was: before.report.score,
    now: report.score,
    at: before.at,
    fixed: gone(before.report, report),
    added: gone(report, before.report),
  };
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

/** Everything is kept in this browser, so reports are read from there. */
export function loadReport(orgId: string, get: (key: string) => string | null) {
  const readJson = (key: string) => {
    try {
      return JSON.parse(get(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const lists: EngineList[] = (['google', 'bing'] as const).map((engine) => {
    const key = `aich.searches.${orgId}.${engine}`;
    const saved = readJson(key);
    const rows = Array.isArray(saved) ? saved : saved?.rows;
    const changed = readJson(`${key}.changed`);
    return {
      engine,
      at: saved?.at ?? '',
      rows: Array.isArray(rows) ? rows : [],
      changed: changed && typeof changed === 'object' ? Object.keys(changed) : [],
    };
  });
  const plan = readJson(`aich.seoPlan.${orgId}`)?.plan;
  return buildReport({
    lists,
    site: readSavedSite(get(siteKey(orgId))),
    plan: plan?.articles ? plan : null,
  });
}

export type NextStep =
  | { kind: 'blocked'; names: string }
  | { kind: 'site'; id: string; pages: number }
  | { kind: 'title' | 'up'; query: string }
  | { kind: 'write'; title: string; keyword: string };

const STEPS_SHOWN = 3;

/** The few things worth doing first: what hides the site, then what is seen most, then smaller things. */
export function nextSteps(
  report: ReturnType<typeof buildReport>,
  pieces: { kind: string; title: string; primaryKeyword?: string | null }[],
): NextStep[] {
  const steps: NextStep[] = [];
  const site = report.site?.report;
  if (site?.blocked?.length) steps.push({ kind: 'blocked', names: site.blocked.join(', ') });

  const problem = (p: SiteReport['problems'][number]): NextStep => ({
    kind: 'site',
    id: p.id,
    pages: p.pages.length,
  });
  const important = site?.problems.find((p) => p.impact === 1);
  if (important) steps.push(problem(important));

  for (const [kind, list] of [
    ['title', 'unclicked'],
    ['up', 'close'],
  ] as const) {
    const [top] = report.searches
      .flatMap((s) => s[list])
      .sort((a, b) => b.impressions - a.impressions);
    if (top) steps.push({ kind, query: top.query });
  }

  const article = report.articles.find((a) => !writtenArticle(a, pieces));
  if (article) steps.push({ kind: 'write', title: article.title, keyword: article.keyword });

  const other = site?.problems.find((p) => p !== important);
  if (other) steps.push(problem(other));
  return steps.slice(0, STEPS_SHOWN);
}
