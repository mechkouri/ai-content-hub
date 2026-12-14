import { deflateRawSync } from 'zlib';
import { DecompressionStream } from 'stream/web';

export {};

(globalThis as any).DecompressionStream ??= DecompressionStream;
const lib = require('../../web/src/lib/search-data');
const { zipFiles } = require('../../web/src/lib/zip');

const enc = (s: string) => new TextEncoder().encode(s);

/** A zip with compressed files, as Google makes them. */
function deflatedZip(files: { name: string; text: string }[]): Uint8Array {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name);
    const data = deflateRawSync(Buffer.from(f.text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(entry, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

const EN = `Top queries,Clicks,Impressions,CTR,Position
haccp cleaning plan,12,400,3%,8.2
"kitchen, hygiene",0,"1,200",0%,2.1
`;
const FR = `﻿Requêtes les plus fréquentes,Clics,Impressions,CTR,Position
plan de nettoyage,5,90,"5,56 %","11,4"
`;
const PAGES = `Top pages,Clicks,Impressions,CTR,Position
https://example.com/a,50,900,5%,3
`;
const DATES = `Date,Clicks,Impressions,CTR,Position
2026-12-01,1,10,10%,5
2026-12-02,1,10,10%,5
2026-12-03,1,10,10%,5
`;

describe('reading a Search Console export', () => {
  it('reads the searches from a CSV file, with quotes and thousands', async () => {
    expect(await lib.readSearches('Queries.csv', enc(EN))).toEqual([
      { query: 'haccp cleaning plan', clicks: 12, impressions: 400, position: 8.2 },
      { query: 'kitchen, hygiene', clicks: 0, impressions: 1200, position: 2.1 },
    ]);
  });

  it('reads a French file with a decimal comma', async () => {
    expect(await lib.readSearches('Requêtes.csv', enc(FR))).toEqual([
      { query: 'plan de nettoyage', clicks: 5, impressions: 90, position: 11.4 },
    ]);
  });

  it('picks the searches inside the downloaded zip, compressed or not', async () => {
    const files = [
      { name: 'Dates.csv', text: DATES },
      { name: 'Queries.csv', text: EN },
      { name: 'Pages.csv', text: PAGES },
    ];
    for (const zip of [
      deflatedZip(files),
      zipFiles(files.map((f) => ({ name: f.name, data: enc(f.text) }))),
    ]) {
      const rows = await lib.readSearches('export.zip', zip);
      expect(rows.map((r: { query: string }) => r.query)).toEqual([
        'haccp cleaning plan',
        'kitchen, hygiene',
      ]);
    }
  });

  it('finds nothing in a file of pages or dates, or in anything else', async () => {
    expect(await lib.readSearches('Pages.csv', enc(PAGES))).toEqual([]);
    expect(await lib.readSearches('Chart.csv', enc(DATES))).toEqual([]);
    expect(await lib.readSearches('notes.txt', enc('hello'))).toEqual([]);
    expect(await lib.readSearches('broken.zip', enc('PK not really'))).toEqual([]);
  });
});

describe('reading a Bing Webmaster Tools export', () => {
  const row = { query: 'haccp', clicks: 7, impressions: 300, position: 6.5 };

  it('reads impressions listed before clicks', async () => {
    const csv = `"Keyword","Impressions","Clicks","CTR","Avg. Position"
"haccp","300","7","2.33%","6.5"
`;
    expect(await lib.readSearches('site_KeywordReport.csv', enc(csv))).toEqual([row]);
  });

  it('takes the position where the page was seen, not where it was clicked', async () => {
    const csv = `Keyword,Impressions,Clicks,CTR,Avg. Impression Position,Avg. Click Position
haccp,300,7,2.33%,6.5,0
`;
    expect(await lib.readSearches('report.csv', enc(csv))).toEqual([row]);
  });
});

describe('real exports', () => {
  it('keeps the file when a few people searched for a web address or a date', async () => {
    const csv = `\uFEFF"Keyword","Impressions","Clicks","CTR","Avg. Position"\r
"normes haccp","207","4","1.93%","6.7343"\r
"dluo","197","0","0%","8.41"\r
"https://example.com/a.pdf","1","0","0%","9"\r
"2026-12-01","1","0","0%","5"\r
"haccp","90","1","1.11%","3"\r
`;
    const rows = await lib.readSearches('site_KeywordReport.csv', enc(csv));
    expect(rows).toHaveLength(5);
  });

  it('keeps every search of a long export, so the totals are right', async () => {
    const lines = Array.from({ length: 1048 }, (_, i) => `search ${i},10,1,10%,5`);
    const rows = await lib.readSearches(
      'Queries.csv',
      enc(['Keyword,Impressions,Clicks,CTR,Position', ...lines].join('\n')),
    );
    expect(lib.keptSearches(rows)).toHaveLength(1048);
  });
});

describe('what to do first', () => {
  const row = (query: string, clicks: number, impressions: number, position: number) => ({
    query,
    clicks,
    impressions,
    position,
  });

  it('lists searches seen but not clicked, then those close to the top', () => {
    const got = lib.searchAdvice([
      row('first and ignored', 1, 500, 2),
      row('first and clicked', 100, 500, 2),
      row('almost there', 3, 200, 8),
      row('almost there, bigger', 9, 300, 14),
      row('far away', 0, 900, 45),
      row('hardly seen', 0, 3, 8),
    ]);
    const names = (list: { query: string }[]) => list.map((r) => r.query);
    expect(names(got.unclicked)).toEqual(['first and ignored']);
    expect(names(got.close)).toEqual(['almost there, bigger', 'almost there']);
    expect(got.clicks).toBe(113);
    expect(got.impressions).toBe(2403);
  });

  it('gives one list to work through, the most seen first, saying what each needs', () => {
    const got = lib.searchAdvice([
      row('seen, never clicked', 0, 240, 7),
      row('nearly first', 16, 243, 4),
      row('far away', 0, 900, 45),
    ]);
    expect(got.todo.map((r: { query: string; need: string }) => [r.query, r.need])).toEqual([
      ['nearly first', 'up'],
      ['seen, never clicked', 'title'],
    ]);
  });

  it('keeps each list short', () => {
    const many = Array.from({ length: 30 }, (_, i) => row(`q${i}`, 1, 100 + i, 8));
    expect(lib.searchAdvice(many).close).toHaveLength(10);
  });
});

describe('what changed since the last file', () => {
  const row = (query: string, clicks: number, impressions = 100, position = 5) => ({
    query,
    clicks,
    impressions,
    position,
  });
  const first = lib.nextSaved({ rows: [], at: '' }, [row('a', 1), row('b', 9)], '2026-11-01');

  it('keeps the file before when a different one is added', () => {
    expect(first).toEqual({ rows: [row('a', 1), row('b', 9)], at: '2026-11-01' });
    const second = lib.nextSaved(first, [row('a', 4), row('b', 9)], '2026-12-01');
    expect(second.before).toEqual({ rows: first.rows, at: '2026-11-01' });
  });

  it('does not lose the comparison when the same file is added twice', () => {
    const second = lib.nextSaved(first, [row('a', 4)], '2026-12-01');
    expect(lib.nextSaved(second, [row('a', 4)], '2026-12-02')).toBe(second);
  });

  it('counts the difference and lists the searches that gained and lost most clicks', () => {
    const got = lib.searchChanges(
      [row('a', 7, 150, 3), row('b', 2), row('new', 1)],
      [row('a', 1, 100, 8), row('b', 9), row('gone', 0)],
    );
    expect([got.clicks, got.views, got.searches]).toEqual([0, 50, 0]);
    expect(got.up.map((r: any) => [r.query, r.clicks])).toEqual([
      ['a', 6],
      ['new', 1],
    ]);
    expect(got.down.map((r: any) => [r.query, r.clicks])).toEqual([['b', -7]]);
  });
});

describe('pages the person says they changed', () => {
  const row = (query: string, clicks: number) => ({ query, clicks, impressions: 100, position: 5 });

  it('leave the to-do list and keep the clicks they had then', () => {
    const todo = [row('a', 1), row('b', 2)];
    const got = lib.splitChanged(todo, [row('a', 6), row('b', 2)], {
      a: { at: '2026-12-14', clicks: 1 },
    });
    expect(got.todo.map((r: any) => r.query)).toEqual(['b']);
    expect(got.changed).toEqual([{ query: 'a', at: '2026-12-14', then: 1, now: 6 }]);
  });

  it('stay listed, newest first, when a newer file no longer has them', () => {
    const got = lib.splitChanged([], [], {
      old: { at: '2026-11-01', clicks: 3 },
      new: { at: '2026-12-01', clicks: 0 },
    });
    expect(got.changed.map((r: any) => [r.query, r.now])).toEqual([
      ['new', null],
      ['old', null],
    ]);
  });
});
