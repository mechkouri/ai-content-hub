/** The content calendar table: reading a person's own file, spreading dates, and the template. */
export interface CalendarRow {
  date: string;
  keyword: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  instructions: string;
  /** This row's own facts; empty means the calendar's document. */
  sourceId?: string;
}

export const RHYTHMS = { daily: [1], three: [2, 2, 3], two: [3, 4], weekly: [7] } as const;
export type Rhythm = keyof typeof RHYTHMS;
export const MAX_ROWS = 60;

export const emptyRow = (): CalendarRow => ({
  date: '',
  keyword: '',
  title: '',
  metaTitle: '',
  metaDescription: '',
  instructions: '',
});

/** CSV as spreadsheets write it: quoted cells, and comma, semicolon or tab between them. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const head = clean.split(/\r?\n/, 1)[0];
  const separator = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') cell += clean[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const plain = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}]/gu, '');

// Headers people use, in English, French and Arabic (our own template's names included).
const HEADERS = {
  date: ['date', 'publishdate', 'date de publication', 'التاريخ'],
  keyword: ['focus keyword', 'keyword', 'mot-clé', 'mot-clé principal', 'الكلمة المفتاحية'],
  title: ['title', 'article title', 'titre', 'titre de l’article', 'العنوان', 'عنوان المقال'],
  metaTitle: ['meta title', 'seo title', 'titre méta', 'méta titre', 'عنوان ميتا'],
  metaDescription: ['meta description', 'méta description', 'description', 'وصف ميتا'],
};

/** "2026-12-31", "31/12/2026" or a date cell from Excel; anything else is left empty. */
export function toIsoDate(value: unknown): string {
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  const s = String(value ?? '').trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (!iso && !local) return '';
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : [local![3], local![2], local![1]];
  const out = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const check = new Date(`${out}T00:00:00Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().startsWith(out) ? out : '';
}

/** The rows of a sheet whose first line names the columns. Returns null when there is no title column. */
export function rowsFromSheet(sheet: unknown[][]): CalendarRow[] | null {
  const head = (sheet[0] ?? []).map((h) => plain(String(h ?? '')));
  const column = (key: keyof typeof HEADERS) => {
    const names = HEADERS[key].map(plain);
    return head.findIndex((h) => names.includes(h));
  };
  const at = {
    date: column('date'),
    keyword: column('keyword'),
    title: column('title'),
    metaTitle: column('metaTitle'),
    metaDescription: column('metaDescription'),
  };
  if (at.title < 0) return null;
  const read = (line: unknown[], i: number, max: number) =>
    String((i < 0 ? '' : line[i]) ?? '')
      .trim()
      .slice(0, max);
  return sheet
    .slice(1)
    .map((line) => ({
      date: at.date < 0 ? '' : toIsoDate(line[at.date]),
      keyword: read(line, at.keyword, 80),
      title: read(line, at.title, 150),
      metaTitle: read(line, at.metaTitle, 90),
      metaDescription: read(line, at.metaDescription, 200),
      instructions: '',
    }))
    .filter((r) => r.title.length >= 3)
    .slice(0, MAX_ROWS);
}

/** Dates from the start day at the chosen rhythm. */
export function spreadDates<T extends { date: string }>(
  rows: T[],
  start: string,
  rhythm: Rhythm,
): T[] {
  const gaps = RHYTHMS[rhythm];
  const day = new Date(`${start}T00:00:00Z`);
  return rows.map((row, i) => {
    if (i) day.setUTCDate(day.getUTCDate() + gaps[(i - 1) % gaps.length]);
    return { ...row, date: day.toISOString().slice(0, 10) };
  });
}

/** Today (or any day) as the person sees it, not in UTC. */
export function localIsoDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** A file to fill in. French and Arabic spreadsheets expect semicolons. */
export function templateCsv(headers: string[], separator: ',' | ';'): string {
  return `﻿${headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(separator)}\r\n`;
}

/** The message for a count: singular wording only for exactly one. */
export function countKey<K extends 'cal.confirm' | 'cal.imported'>(base: K, n: number) {
  return `${base}${n === 1 ? 'One' : 'Many'}` as `${K}One` | `${K}Many`;
}

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/** The table as a file the person can keep or edit, and upload again. */
export function calendarCsv(
  headers: string[],
  rows: Pick<CalendarRow, 'date' | 'keyword' | 'title' | 'metaTitle' | 'metaDescription'>[],
  separator: ',' | ';',
): string {
  const lines = rows.map((r) =>
    [r.date, r.keyword, r.title, r.metaTitle, r.metaDescription]
      .map((v) => csvCell(v ?? ''))
      .join(separator),
  );
  return templateCsv(headers, separator) + lines.map((l) => `${l}\r\n`).join('');
}

/** Articles still to write, by day, while the schedule runs: shown on the main calendar. */
export function plannedByDay(
  plan: { enabled: boolean; items: { title: string; date?: string; status?: string }[] } | null,
): Map<string, string[]> {
  const days = new Map<string, string[]>();
  if (!plan?.enabled) return days;
  for (const i of plan.items) {
    if (i.status !== 'pending' || !i.date) continue;
    days.set(i.date, [...(days.get(i.date) ?? []), i.title]);
  }
  return days;
}
