import { bingRows, googlePages, googleRows, pickSite } from './engines';

describe('reading what the search engines answer', () => {
  it('adds up Bing’s weekly lines, weighting the place by how often it was seen', () => {
    const line = (q: string, c: number, i: number, p: number) => ({
      Query: q,
      Clicks: c,
      Impressions: i,
      AvgImpressionPosition: p,
    });
    expect(bingRows({ d: [line('a', 1, 10, 2), line('a', 2, 30, 6), line('b', 0, 5, 9)] })).toEqual(
      [
        { query: 'a', clicks: 3, impressions: 40, position: 5 },
        { query: 'b', clicks: 0, impressions: 5, position: 9 },
      ],
    );
    expect(bingRows({})).toEqual([]);
  });

  it('reads Google’s rows', () => {
    const rows = [{ keys: ['x'], clicks: 2, impressions: 20, position: 3.456 }];
    expect(googleRows({ rows })).toEqual([
      { query: 'x', clicks: 2, impressions: 20, position: 3.5 },
    ]);
    expect(googleRows({})).toEqual([]);
  });

  it('chooses the person’s website, however Google or Bing write it', () => {
    const sites = ['https://other.example/', 'sc-domain:atlas.example', 'http://bread.example/'];
    expect(pickSite(sites, 'www.atlas.example')).toBe('sc-domain:atlas.example');
    expect(pickSite(sites, 'https://bread.example/about')).toBe('http://bread.example/');
    expect(pickSite(sites, 'nothing.example')).toBeNull();
    expect(pickSite(['https://only.example/'])).toBe('https://only.example/');
  });
});

describe('reading the pages Google shows', () => {
  it('reads one line per page, rounding the place', () => {
    const rows = [
      { keys: ['https://a.example/blog/x'], clicks: 4, impressions: 80, position: 7.26 },
      { keys: [''], clicks: 1, impressions: 1, position: 1 },
    ];
    expect(googlePages({ rows })).toEqual([
      { page: 'https://a.example/blog/x', clicks: 4, impressions: 80, position: 7.3 },
    ]);
    expect(googlePages(null)).toEqual([]);
  });
});
