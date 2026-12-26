/** Where each published article stands on Google. Pure code: the page only shows it. */

import { csvText } from './seo-plan';

export type RankGroup = 'top3' | 'page1' | 'page2' | 'far' | 'none';

export interface PageLine {
  page: string;
  clicks: number;
  impressions: number;
  position: number;
}

interface JobLike {
  contentId: string;
  status: string;
  externalUrl: string | null;
  publishedAt: string | null;
}
interface ArticleLike {
  id: string;
  title: string;
  kind: string;
}

export interface RankRow {
  id: string;
  title: string;
  url: string;
  position: number | null;
  /** Places gained since the 28 days before: above 0 is better, below 0 is worse. */
  move: number | null;
  clicks: number;
  impressions: number;
  group: RankGroup;
}

/** The same page, whichever way its address was written. */
export function pageKey(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, '');
    return `${u.hostname.replace(/^www\./i, '')}${path}`.toLowerCase();
  } catch {
    return '';
  }
}

export function groupOf(position: number | null): RankGroup {
  if (position == null) return 'none';
  if (position < 4) return 'top3';
  if (position <= 10) return 'page1';
  if (position <= 20) return 'page2';
  return 'far';
}

const round = (n: number) => Math.round(n * 10) / 10;

export function rankRows(
  jobs: JobLike[],
  articles: ArticleLike[],
  now: PageLine[],
  before: PageLine[],
): RankRow[] {
  const byKey = (lines: PageLine[]) => new Map(lines.map((l) => [pageKey(l.page), l]));
  const current = byKey(now);
  const old = byKey(before);
  // The newest published link of each article.
  const newest = new Map<string, JobLike>();
  for (const j of jobs) {
    if (j.status !== 'PUBLISHED' || !pageKey(j.externalUrl)) continue;
    const seen = newest.get(j.contentId);
    if (!seen || (j.publishedAt ?? '') > (seen.publishedAt ?? '')) newest.set(j.contentId, j);
  }
  const rows: RankRow[] = [];
  for (const a of articles) {
    const job = newest.get(a.id);
    if (a.kind !== 'ARTICLE' || !job) continue;
    const key = pageKey(job.externalUrl);
    const n = current.get(key);
    const o = old.get(key);
    const position = n && n.impressions > 0 ? n.position : null;
    rows.push({
      id: a.id,
      title: a.title,
      url: job.externalUrl!,
      position,
      move: position != null && o && o.impressions > 0 ? round(o.position - position) : null,
      clicks: n?.clicks ?? 0,
      impressions: n?.impressions ?? 0,
      group: groupOf(position),
    });
  }
  return rows.sort((x, y) => (x.position ?? Infinity) - (y.position ?? Infinity));
}

export function rankSummary(rows: RankRow[]): Record<RankGroup, number> {
  const out: Record<RankGroup, number> = { top3: 0, page1: 0, page2: 0, far: 0, none: 0 };
  for (const r of rows) out[r.group]++;
  return out;
}

export interface BoostRow extends RankRow {
  reason: 'dropped' | 'almost';
}

/** A fall of this many places, or more, is worth a look. */
const DROP = 3;

/**
 * Articles worth improving first: the ones that lost places, then the ones on page 2, which a better article can
 * lift onto page 1. Articles not shown yet, and far ones, need time or a new topic, not an edit.
 */
export function boostList(rows: RankRow[]): BoostRow[] {
  const dropped = rows
    .filter((r) => r.position != null && r.move != null && r.move <= -DROP)
    .sort((a, b) => a.move! - b.move!)
    .map((r) => ({ ...r, reason: 'dropped' as const }));
  const almost = rows
    .filter((r) => r.group === 'page2' && !dropped.some((d) => d.id === r.id))
    .sort((a, b) => a.position! - b.position!)
    .map((r) => ({ ...r, reason: 'almost' as const }));
  return [...dropped, ...almost];
}

/** The rows as a spreadsheet that opens in Excel or Google Sheets. */
export function ranksToCsv(rows: RankRow[], header: string[]): string {
  return csvText([
    header,
    ...rows.map((r) => [r.title, r.url, r.position ?? '', r.move ?? '', r.clicks, r.impressions]),
  ]);
}

/** The articles that lost the most places, for the dashboard's "needs attention" list. */
export function rankDrops(rows: RankRow[], max = 5): BoostRow[] {
  return boostList(rows)
    .filter((r) => r.reason === 'dropped')
    .slice(0, max);
}
