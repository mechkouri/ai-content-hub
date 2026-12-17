/**
 * The export of Google Search Console or Bing Webmaster Tools, read in the browser: the file never leaves the
 * person's computer, and no account has to be connected. Columns are mostly found by place, because their names
 * follow the language of the export: search, two counts, CTR, position. The two engines order the counts
 * differently, but clicks are never more than impressions, which tells them apart.
 */

export interface SearchRow {
  query: string;
  clicks: number;
  impressions: number;
  position: number;
}

const MAX_UNPACKED = 20 * 1024 * 1024;

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const count = (s: string) => Number(s.replace(/\D/g, ''));

/** The searches in one table, or none when it lists pages, dates or something else. */
function searchRows(text: string): SearchRow[] {
  const out: SearchRow[] = [];
  let notSearches = 0;
  const [header = [], ...table] = csvRows(text);
  // Bing can give two positions: where the page was seen counts, not where it was clicked.
  const seenAt = header.findIndex((h) => /impression/i.test(h) && /posi/i.test(h));
  for (const cells of table) {
    if (cells.length < 5) continue;
    const query = cells[0].trim();
    if (!query) continue;
    if (/^https?:\/\//i.test(query) || /^\d{4}-\d{2}-\d{2}$/.test(query)) notSearches++;
    const position = Number(cells[seenAt > 0 ? seenAt : cells.length - 1].replace(',', '.'));
    if (!/\d/.test(cells[2]) || !Number.isFinite(position) || position <= 0) continue;
    const counts = [count(cells[1]), count(cells[2])];
    out.push({ query, clicks: Math.min(...counts), impressions: Math.max(...counts), position });
  }
  // A table of pages or dates is all addresses or dates; a few people also search for one.
  return notSearches > out.length / 2 ? [] : out;
}

/** The files of a zip, listed at its end; each is stored as it is or deflated. */
async function unzip(bytes: Uint8Array): Promise<{ name: string; text: string }[]> {
  const g = globalThis as any;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return [];

  const files: { name: string; text: string }[] = [];
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);

    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    let data = bytes.subarray(start, start + size);
    if (method === 8) {
      const unpacked = new g.Response(
        new g.Blob([data]).stream().pipeThrough(new g.DecompressionStream('deflate-raw')),
      );
      data = new Uint8Array(await unpacked.arrayBuffer());
    } else if (method !== 0) continue;
    total += data.length;
    if (total > MAX_UNPACKED) break;
    files.push({ name, text: new TextDecoder().decode(data) });
  }
  return files;
}

const SEARCHES_FILE = /quer|keyword|requ[eê]t|استعلام|طلب/i;

/** The searches from the downloaded zip or from one of its CSV files; empty when there are none to read. */
export async function readSearches(filename: string, bytes: Uint8Array): Promise<SearchRow[]> {
  try {
    if (!/\.zip$/i.test(filename)) {
      return /\.csv$/i.test(filename) ? searchRows(new TextDecoder().decode(bytes)) : [];
    }
    const files = (await unzip(bytes)).filter((f) => /\.csv$/i.test(f.name));
    const named = files.find((f) => SEARCHES_FILE.test(f.name));
    if (named) return searchRows(named.text);
    // Another language: the table with the most searches is the list of searches.
    return files.map((f) => searchRows(f.text)).sort((a, b) => b.length - a.length)[0] ?? [];
  } catch {
    return [];
  }
}

const SHOWN = 10;
/** More than either engine exports, and still small enough to keep in the browser. */
const MAX_KEPT = 5000;

export const keptSearches = (rows: SearchRow[]) =>
  [...rows].sort((a, b) => b.impressions - a.impressions).slice(0, MAX_KEPT);

/**
 * What to do first. "Unclicked": on the first page but chosen far less than usual, so the title and description
 * need work. "Close": between places 4 and 20, where a better article can gain the most visits.
 */
/**
 * A search already on the first page has a page of yours behind it: improving that page is safer than writing a second
 * one that competes with it. Further down, a new article is the way up.
 */
export const bestAction = (row: { need: 'title' | 'up'; position: number }) =>
  row.need === 'title' || Math.round(row.position) <= 10 ? 'page' : 'article';

export function searchAdvice(rows: SearchRow[]) {
  const bySeen = (a: SearchRow, b: SearchRow) => b.impressions - a.impressions;
  const unclicked = rows
    .filter(
      (r) =>
        r.position <= 10 &&
        r.impressions >= 30 &&
        r.clicks / r.impressions < (r.position <= 3 ? 0.08 : 0.01),
    )
    .sort(bySeen)
    .slice(0, SHOWN);
  const close = rows
    .filter(
      (r) => r.position > 3 && r.position <= 20 && r.impressions >= 10 && !unclicked.includes(r),
    )
    .sort(bySeen)
    .slice(0, SHOWN);
  const todo = [
    ...unclicked.map((r) => ({ ...r, need: 'title' as const })),
    ...close.map((r) => ({ ...r, need: 'up' as const })),
  ].sort(bySeen);
  return {
    todo,
    clicks: rows.reduce((n, r) => n + r.clicks, 0),
    impressions: rows.reduce((n, r) => n + r.impressions, 0),
    unclicked,
    close,
  };
}

export interface SavedSearches {
  rows: SearchRow[];
  at: string;
  /** The file added before this one, to show what changed. */
  before?: { rows: SearchRow[]; at: string };
}

/** Adding the same file again keeps the comparison that is already there. */
export function nextSaved(old: SavedSearches, rows: SearchRow[], at: string): SavedSearches {
  if (!old.rows.length) return { rows, at };
  if (JSON.stringify(old.rows) === JSON.stringify(rows)) return old;
  return { rows, at, before: { rows: old.rows, at: old.at } };
}

const CHANGES_SHOWN = 5;

export function searchChanges(rows: SearchRow[], before: SearchRow[]) {
  const was = new Map(before.map((r) => [r.query, r]));
  const sum = (list: SearchRow[], k: 'clicks' | 'impressions') =>
    list.reduce((n, r) => n + r[k], 0);
  const moved = rows.map((r) => ({
    query: r.query,
    clicks: r.clicks - (was.get(r.query)?.clicks ?? 0),
    now: r.clicks,
  }));
  return {
    clicks: sum(rows, 'clicks') - sum(before, 'clicks'),
    views: sum(rows, 'impressions') - sum(before, 'impressions'),
    searches: rows.length - before.length,
    up: moved
      .filter((r) => r.clicks > 0)
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, CHANGES_SHOWN),
    down: moved
      .filter((r) => r.clicks < 0)
      .sort((a, b) => a.clicks - b.clicks)
      .slice(0, CHANGES_SHOWN),
  };
}

/** Searches whose page the person says they changed, with the clicks it had on that day. */
export type Changed = Record<string, { at: string; clicks: number }>;

export function splitChanged<T extends { query: string }>(
  todo: T[],
  rows: SearchRow[],
  changed: Changed,
) {
  const now = new Map(rows.map((r) => [r.query, r.clicks]));
  const has = (query: string) => Object.prototype.hasOwnProperty.call(changed, query);
  return {
    todo: todo.filter((r) => !has(r.query)),
    changed: Object.entries(changed)
      .map(([query, c]) => ({ query, at: c.at, then: c.clicks, now: now.get(query) ?? null }))
      .sort((a, b) => b.at.localeCompare(a.at)),
  };
}

/** The searches worth building a plan around, from the lists kept for each engine. */
export function planSearches(lists: SearchRow[][], max = 20): string[] {
  const seen = lists.flat().sort((a, b) => b.impressions - a.impressions);
  return [...new Set(seen.map((r) => r.query.slice(0, 200)))].slice(0, max);
}
