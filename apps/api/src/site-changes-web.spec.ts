export {};

const { nextSite, siteChanges } = require('../../web/src/lib/seo-report');

const A = 'https://x.com/a';
const B = 'https://x.com/b';
const report = (score: number, problems: Record<string, string[]>, pages = [A, B]) => ({
  url: 'https://x.com/',
  score,
  hasSitemap: true,
  pages: pages.map((url) => ({ url, title: url, score })),
  problems: Object.entries(problems).map(([id, list]) => ({ id, impact: 1, pages: list })),
  duplicateTitles: [],
  unreadable: [],
});

describe('what changed since the last website check', () => {
  const first = nextSite(null, report(60, { h1: [A, B], alt: [A] }), '2026-12-01');

  it('has nothing to compare the first time', () => {
    expect(first.before).toBeUndefined();
    expect(siteChanges(first)).toBeNull();
  });

  it('counts the pages fixed and the new problems', () => {
    const second = nextSite(first, report(80, { alt: [A], meta: [B] }), '2026-12-02');
    expect(siteChanges(second)).toEqual({
      was: 60,
      now: 80,
      at: '2026-12-01',
      fixed: [{ id: 'h1', pages: 2 }],
      added: [{ id: 'meta', pages: 1 }],
    });
  });

  it('does not call a page fixed only because it was not checked this time', () => {
    const second = nextSite(first, report(70, { h1: [A] }, [A]), '2026-12-02');
    expect(siteChanges(second)?.fixed).toEqual([{ id: 'alt', pages: 1 }]);
  });

  it('keeps the comparison when nothing changed since', () => {
    const second = nextSite(first, report(80, {}), '2026-12-02');
    const third = nextSite(second, report(80, {}), '2026-12-03');
    expect(third.at).toBe('2026-12-03');
    expect(siteChanges(third)?.was).toBe(60);
  });

  it('starts again for another website', () => {
    const other = { ...report(90, {}), url: 'https://other.com/' };
    expect(nextSite(first, other, '2026-12-02').before).toBeUndefined();
  });
});
