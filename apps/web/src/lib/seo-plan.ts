import { plain } from './quick-create';

export type Intent = 'informational' | 'local' | 'commercial' | 'transactional';

export interface SiteCheck {
  id: string;
  ok: boolean;
  impact: 1 | 2 | 3;
  params?: Record<string, number>;
}

export interface SeoPlan {
  summary: string;
  clusters: { name: string; intent: Intent; keywords: string[] }[];
  articles: {
    title: string;
    keyword: string;
    intent: Intent;
    why: string;
    outline: string[];
    priority: number;
    covered: boolean;
  }[];
  quickWins: string[];
  site: { url: string; score: number; checks: SiteCheck[] } | null;
  siteError: string | null;
  // Plans kept in the browser from before these existed do not have them.
  competitors?: { url: string; title: string; headings: string[]; error: string | null }[];
  strategies?: Strategy[];
  gaps?: string[];
  strategiesError?: string | null;
}

export interface Strategy {
  name: string;
  type: 'seo' | 'aeo' | 'geo' | 'local';
  goal: string;
  why: string;
  steps: string[];
  content: string[];
  measure: string;
  effort: 'low' | 'medium' | 'high';
  when: 'week' | 'month' | 'quarter';
}

/** One spreadsheet cell. A leading = + - @ would be run as a formula by a spreadsheet, so it is made plain text. */
function cell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Rows as CSV text (the BOM keeps Arabic and accents readable in Excel). */
export const csvText = (rows: (string | number)[][]) =>
  `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`;

/** The plan as a CSV file that opens in Excel or Google Sheets (the BOM keeps Arabic and accents readable). */
export function planToCsv(plan: SeoPlan, header: [string, string, string, string, string]): string {
  const rows: (string | number)[][] = [
    header,
    ...plan.articles.map((a) => [a.priority, a.title, a.keyword, a.intent, a.outline.join(' | ')]),
    ...plan.clusters.flatMap((c) => c.keywords.map((k) => ['', '', k, c.intent, c.name])),
  ];
  return csvText(rows);
}

/** What the plan was made from: the article is written from the same document, in the same language. */
export interface PlanOrigin {
  sourceId?: string;
  language?: string;
}

/** Where "Write this article" leads: the quick create box, with the topic and keyword filled in. */
export function writeArticleLink(title: string, keyword: string, from: PlanOrigin = {}): string {
  const params = new URLSearchParams({ topic: title, keyword });
  if (from.sourceId) params.set('sourceId', from.sourceId);
  if (from.language) params.set('language', from.language);
  return `/studio?${params.toString()}`;
}

/** Two keywords are the same search when only capitals, accents or spaces differ; articles keep 80 characters. */
const keywordKey = (s: string) => plain(s.slice(0, 80)).trim();

/**
 * The article already written for a planned one: same focus keyword or same title. The keyword box of quick
 * create keeps 80 characters.
 */
export function writtenArticle<
  P extends { kind: string; title: string; primaryKeyword?: string | null },
>(planned: { title: string; keyword: string }, pieces: P[]): P | undefined {
  const keyword = keywordKey(planned.keyword);
  const title = plain(planned.title).trim();
  return pieces.find(
    (p) =>
      p.kind === 'ARTICLE' &&
      ((keyword !== '' && keywordKey(p.primaryKeyword ?? '') === keyword) ||
        plain(p.title).trim() === title),
  );
}

/** Other articles in the same language aiming at the same keyword: they compete with each other in search. */
export function sameKeywordArticles<
  P extends { id: string; kind: string; language: string; primaryKeyword?: string | null },
>(keyword: string, current: { id: string; language: string }, pieces: P[]): P[] {
  const wanted = keywordKey(keyword);
  if (!wanted) return [];
  return pieces.filter(
    (p) =>
      p.id !== current.id &&
      p.kind === 'ARTICLE' &&
      p.language === current.language &&
      keywordKey(p.primaryKeyword ?? '') === wanted,
  );
}

const FILLER = new Set(
  'pour dans avec vous nous votre notre cette elle sont plus tout tous that with your from this what have will about comment quel quelle quels'.split(
    ' ',
  ),
);
const topicWords = (s: string) =>
  new Set(
    plain(s)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 4 && !FILLER.has(w)),
  );

/**
 * Other articles in the same language on a close topic, best match first: the ones worth linking to from this
 * article. It compares the words of titles and focus keywords. Articles on the very same keyword are left out
 * because those compete with this one (see {@link sameKeywordArticles}) rather than support it.
 */
export function linkableArticles<
  P extends {
    id: string;
    kind: string;
    language: string;
    title: string;
    primaryKeyword?: string | null;
  },
>(
  current: { id: string; language: string; title: string; keyword: string },
  pieces: P[],
  max = 4,
): { piece: P; shared: string[] }[] {
  const mine = topicWords(`${current.title} ${current.keyword}`);
  if (mine.size === 0) return [];
  const rivals = new Set(sameKeywordArticles(current.keyword, current, pieces).map((p) => p.id));
  return pieces
    .filter(
      (p) =>
        p.id !== current.id &&
        p.kind === 'ARTICLE' &&
        p.language === current.language &&
        !rivals.has(p.id),
    )
    .map((piece) => {
      const theirs = topicWords(`${piece.title} ${piece.primaryKeyword ?? ''}`);
      return { piece, shared: [...mine].filter((w) => theirs.has(w)) };
    })
    .filter((m) => m.shared.length > 0)
    .sort((a, b) => b.shared.length - a.shared.length)
    .slice(0, max);
}

export interface SiteReport {
  url: string;
  score: number;
  hasSitemap: boolean;
  /** Search engines and AI assistants the site's robots.txt shuts out. */
  blocked?: string[];
  pages: { url: string; title: string; score: number }[];
  problems: { id: string; impact: 1 | 2 | 3; pages: string[] }[];
  duplicateTitles: { title: string; pages: string[] }[];
  unreadable: string[];
}

/** People type "www.example.com"; the server needs a full address. */
export const fullAddress = (site: string) =>
  /^https?:\/\//i.test(site.trim()) ? site.trim() : `https://${site.trim()}`;

/** The website check as a to-do list: one row for every problem on every page, most important first. */
export function reportToCsv(
  report: SiteReport,
  words: {
    header: [string, string, string];
    problem: (id: string) => string;
    impact: (level: 1 | 2 | 3) => string;
    sameTitle: string;
  },
): string {
  return csvText([
    words.header,
    ...report.problems.flatMap((p) =>
      p.pages.map((url) => [words.impact(p.impact), words.problem(p.id), url]),
    ),
    ...report.duplicateTitles.flatMap((d) =>
      d.pages.map((url) => [words.impact(2), `${words.sameTitle} ${d.title}`, url]),
    ),
  ]);
}

/**
 * "Write this article" from a strategy: the article follows its goal and steps. Figures are removed, because what
 * is typed as instructions counts as confirmed when the article is checked, and the AI wrote this text.
 */
export function strategyInstructions(s: { goal: string; steps: string[] }): string {
  return [s.goal, ...s.steps]
    .join(' ')
    .replace(/\p{Nd}+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

export function strategyArticleLink(
  title: string,
  s: { goal: string; steps: string[] },
  from: PlanOrigin = {},
): string {
  const instructions = strategyInstructions(s);
  return `${writeArticleLink(title, title, from)}&${new URLSearchParams({ instructions }).toString()}`;
}

/** What to write week by week: the strategies' titles taken in turn, or else the planned articles. */
export function weeklyItems(plan: {
  strategies?: { goal: string; steps: string[]; content: string[] }[];
  articles: { title: string }[];
}): { title: string; instructions: string }[] {
  const strategies = plan.strategies ?? [];
  const items: { title: string; instructions: string }[] = [];
  const longest = Math.max(0, ...strategies.map((s) => s.content.length));
  for (let i = 0; i < longest; i++)
    for (const s of strategies)
      if (s.content[i]) items.push({ title: s.content[i], instructions: strategyInstructions(s) });
  if (!items.length)
    items.push(...plan.articles.map((a) => ({ title: a.title, instructions: '' })));
  return (
    items
      .map((i) => ({ ...i, title: i.title.trim().slice(0, 150) }))
      // A title with a blank to fill, such as "[city]", must not be written as it is.
      .filter((i) => i.title.length >= 3 && !/\[.*\]/.test(i.title))
      .slice(0, 30)
  );
}
