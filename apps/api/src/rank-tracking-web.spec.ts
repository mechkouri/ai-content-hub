export {};

const rank = require('../../web/src/lib/rank-tracking');

const job = (contentId: string, url: string | null, status = 'PUBLISHED') => ({
  contentId,
  status,
  externalUrl: url,
  publishedAt: '2026-12-20T06:00:00Z',
});
const article = (id: string, title: string, kind = 'ARTICLE') => ({ id, title, kind });
const pg = (page: string, position: number, clicks = 1, impressions = 10) => ({
  page,
  position,
  clicks,
  impressions,
});

describe('rank tracking: matching an address', () => {
  it('ignores www, the scheme, a trailing slash, the query, the hash and capital letters', () => {
    expect(rank.pageKey('https://www.Site.com/fr/blog/Abc/?utm=1#top')).toBe(
      'site.com/fr/blog/abc',
    );
    expect(rank.pageKey('http://site.com/fr/blog/abc')).toBe('site.com/fr/blog/abc');
    expect(rank.pageKey('')).toBe('');
    expect(rank.pageKey(null)).toBe('');
  });
});

describe('rank tracking: where each article stands', () => {
  const articles = [
    article('a', 'First'),
    article('b', 'Second'),
    article('c', 'Third'),
    article('d', 'A post', 'SOCIAL_POST'),
  ];
  const jobs = [
    job('a', 'https://site.com/blog/a'),
    job('b', 'https://site.com/blog/b'),
    job('c', 'https://site.com/blog/c'),
    job('d', 'https://site.com/blog/d'),
    job('a', 'https://site.com/blog/old', 'FAILED'),
  ];
  const now = [pg('https://www.site.com/blog/a/', 3.2, 9, 100), pg('https://site.com/blog/b', 14)];
  const before = [pg('https://site.com/blog/a', 5.2), pg('https://site.com/blog/b', 9)];

  it('lists published articles only, best place first, articles Google has not shown last', () => {
    const rows = rank.rankRows(jobs, articles, now, before);
    expect(rows.map((r: any) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('gives the place, the move and the group', () => {
    const [a, b, c] = rank.rankRows(jobs, articles, now, before);
    expect(a).toMatchObject({ position: 3.2, move: 2, group: 'top3', clicks: 9, impressions: 100 });
    expect(b).toMatchObject({ position: 14, move: -5, group: 'page2' });
    expect(c).toMatchObject({ position: null, move: null, group: 'none' });
  });

  it('has no move when the article was not shown before', () => {
    const [a] = rank.rankRows(jobs, articles, now, []);
    expect(a.move).toBeNull();
  });

  it('keeps the newest link of an article published twice', () => {
    const twice = [
      { ...job('a', 'https://site.com/blog/older'), publishedAt: '2026-12-01T00:00:00Z' },
      job('a', 'https://site.com/blog/a'),
    ];
    const rows = rank.rankRows(twice, articles, now, before);
    expect(rows).toHaveLength(1);
    expect(rows[0].position).toBe(3.2);
  });

  it('groups places', () => {
    expect(rank.groupOf(1)).toBe('top3');
    expect(rank.groupOf(3.9)).toBe('top3');
    expect(rank.groupOf(4)).toBe('page1');
    expect(rank.groupOf(10)).toBe('page1');
    expect(rank.groupOf(10.1)).toBe('page2');
    expect(rank.groupOf(20)).toBe('page2');
    expect(rank.groupOf(35)).toBe('far');
    expect(rank.groupOf(null)).toBe('none');
  });

  it('counts the groups for the summary', () => {
    const rows = rank.rankRows(jobs, articles, now, before);
    expect(rank.rankSummary(rows)).toEqual({ top3: 1, page1: 0, page2: 1, far: 0, none: 1 });
  });
});

describe('rank tracking: articles worth improving', () => {
  const row = (id: string, position: number | null, move: number | null) => ({
    id,
    title: id,
    url: `https://site.com/${id}`,
    position,
    move,
    clicks: 0,
    impressions: 0,
    group: rank.groupOf(position),
  });

  it('lists page-2 articles, the nearest to page 1 first', () => {
    const list = rank.boostList([row('a', 18, null), row('b', 11.5, null), row('c', 5, 0)]);
    expect(list.map((r: any) => [r.id, r.reason])).toEqual([
      ['b', 'almost'],
      ['a', 'almost'],
    ]);
  });

  it('lists an article that lost 3 places or more, even on page 1, the biggest fall first', () => {
    const list = rank.boostList([row('a', 6, -3), row('b', 9, -6.5), row('c', 4, -2.9)]);
    expect(list.map((r: any) => [r.id, r.reason])).toEqual([
      ['b', 'dropped'],
      ['a', 'dropped'],
    ]);
  });

  it('puts a falling page-2 article under "dropped", once', () => {
    const list = rank.boostList([row('a', 15, -4)]);
    expect(list).toHaveLength(1);
    expect(list[0].reason).toBe('dropped');
  });

  it('ignores articles Google has not shown, far ones, and good ones', () => {
    const list = rank.boostList([row('a', null, null), row('b', 40, null), row('c', 2, 1)]);
    expect(list).toEqual([]);
  });
});

describe('rank tracking: the spreadsheet', () => {
  const rows = [
    {
      id: 'a',
      title: 'Prix d’un site',
      url: 'https://site.com/a',
      position: 3.2,
      move: 2,
      clicks: 9,
      impressions: 100,
      group: 'top3',
    },
    {
      id: 'b',
      title: '=HYPERLINK("x")',
      url: 'https://site.com/b',
      position: null,
      move: null,
      clicks: 0,
      impressions: 0,
      group: 'none',
    },
  ];
  const head = ['Article', 'Address', 'Place', 'Move', 'Clicks', 'Views'];

  it('has a header and one line per article, with empty cells where Google has no number', () => {
    const lines = rank
      .ranksToCsv(rows, head)
      .replace(/^\uFEFF/, '')
      .split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('"Article","Address","Place","Move","Clicks","Views"');
    expect(lines[1]).toBe('"Prix d’un site","https://site.com/a","3.2","2","9","100"');
    expect(lines[2]).toContain('"","","0","0"');
  });

  it('never lets a title run as a formula, and keeps accents readable in Excel', () => {
    const csv = rank.ranksToCsv(rows, head);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe('rank tracking: drops for the dashboard', () => {
  const r = (id: string, position: number | null, move: number | null) => ({
    id,
    title: id,
    url: `https://site.com/${id}`,
    position,
    move,
    clicks: 0,
    impressions: 0,
    group: rank.groupOf(position),
  });

  it('keeps only articles that lost places, the biggest fall first, at most five', () => {
    const rows = [
      r('a', 12, -3),
      r('b', 15, null),
      r('c', 4, 2),
      r('d', 9, -8),
      ...[1, 2, 3, 4, 5].map((n) => r(`x${n}`, 8, -4)),
    ];
    const drops = rank.rankDrops(rows);
    expect(drops).toHaveLength(5);
    expect(drops[0].id).toBe('d');
    expect(drops.every((d: any) => d.move <= -3)).toBe(true);
  });

  it('is empty when nothing fell', () => {
    expect(rank.rankDrops([r('a', 3, 1), r('b', null, null)])).toEqual([]);
  });
});
