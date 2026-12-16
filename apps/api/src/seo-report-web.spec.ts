export {};

const { buildReport, readSavedSite, HOW_IDS } = require('../../web/src/lib/seo-report');
const { MESSAGES } = require('../../web/src/lib/i18n/messages');

const row = (query: string, clicks: number, impressions: number, position: number) => ({
  query,
  clicks,
  impressions,
  position,
});

const site = {
  url: 'https://example.com/',
  score: 80,
  hasSitemap: true,
  blocked: [],
  pages: [{ url: 'https://example.com/', title: 'Home', score: 80 }],
  problems: [{ id: 'h1', impact: 1, pages: ['https://example.com/'] }],
  duplicateTitles: [],
  unreadable: [],
};

describe('the full SEO report', () => {
  it('adds up each engine and keeps the two apart', () => {
    const r = buildReport({
      lists: [
        { engine: 'google', at: '2026-12-01', rows: [row('a', 0, 100, 5), row('b', 10, 50, 2)] },
        { engine: 'bing', at: '2026-12-02', rows: [row('c', 1, 20, 8)] },
      ],
      site: null,
      plan: null,
    });
    expect(r.searches.map((s: any) => [s.engine, s.clicks, s.impressions])).toEqual([
      ['google', 10, 150],
      ['bing', 1, 20],
    ]);
    expect(r.searches[0].unclicked.map((x: any) => x.query)).toEqual(['a']);
    expect(r.empty).toBe(false);
  });

  it('leaves out an engine with no searches and a search already worked on', () => {
    const r = buildReport({
      lists: [
        { engine: 'google', at: '', rows: [] },
        { engine: 'bing', at: '', rows: [row('a', 0, 100, 5)], changed: ['a'] },
      ],
      site: null,
      plan: null,
    });
    expect(r.searches).toHaveLength(1);
    expect(r.searches[0].unclicked).toEqual([]);
    expect(r.searches[0].close).toEqual([]);
    expect(r.searches[0].impressions).toBe(100);
  });

  it('says it is empty when there is nothing to report', () => {
    expect(buildReport({ lists: [], site: null, plan: null }).empty).toBe(true);
  });

  it('carries the website check, the strategy and the next articles', () => {
    const articles = Array.from({ length: 8 }, (_, i) => ({ title: `t${i}`, keyword: `k${i}` }));
    const r = buildReport({
      lists: [],
      site: { report: site, at: '2026-12-03' },
      plan: { articles, strategies: [{ name: 's' }], gaps: ['g'] },
    });
    expect(r.site.report.score).toBe(80);
    expect(r.strategies).toHaveLength(1);
    expect(r.gaps).toEqual(['g']);
    expect(r.articles).toHaveLength(5);
    expect(r.empty).toBe(false);
  });

  it('reads a kept website check and ignores anything unreadable', () => {
    const kept = JSON.stringify({ report: site, at: '2026-12-03' });
    expect(readSavedSite(kept)?.report.score).toBe(80);
    expect(readSavedSite(null)).toBeNull();
    expect(readSavedSite('{')).toBeNull();
    expect(readSavedSite(JSON.stringify({ report: { score: 1 } }))).toBeNull();
  });

  it('explains how to fix every website problem in the three languages', () => {
    const { auditPage } = require('./strategy/site-audit');
    const ids = auditPage('<html></html>', 'http://x.com/').checks.map((c: any) => c.id);
    expect([...HOW_IDS].sort()).toEqual([...ids].sort());
    for (const lang of ['en', 'fr', 'ar']) {
      for (const id of ids) expect(MESSAGES[lang][`how.${id}`]).toBeTruthy();
    }
  });
});
