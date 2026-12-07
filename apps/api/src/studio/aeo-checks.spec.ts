import { seoChecks } from './content-guard';
import { ArticleContent } from './content-schemas';

const para = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
const SITE = 'https://www.site.example/';

const article = (bodies: string[], over: Partial<ArticleContent> = {}): ArticleContent => ({
  seoTitle: 'A title',
  metaDescription: 'A description',
  slug: 'a-title',
  h1: 'A title',
  excerpt: 'x',
  introduction: 'Short answer.',
  sections: bodies.map((body, i) => ({ heading: `Part ${i + 1}`, body })),
  conclusion: 'End.',
  faq: [],
  internalLinkSuggestions: [],
  featuredImageBrief: 'x',
  imageAltText: 'x',
  structuredData: { type: 'Article' },
  ...over,
});

const byId = (a: ArticleContent, websiteUrl?: string) =>
  Object.fromEntries(seoChecks(a, { length: 'short', websiteUrl }).map((c) => [c.id, c] as const));

describe('links to your own website and to other sources', () => {
  const body =
    'See [temperatures](https://site.example/temperature/) and [the agency](https://agency.example/).';

  it('counts the links really in the text once the website is known', () => {
    const one = byId(article([body]), SITE);
    expect(one['site-links']).toMatchObject({ ok: false, params: { n: 1 } });
    expect(one['internal-links']).toBeUndefined();
    const two = byId(article([body, '[more](https://www.site.example/more/)']), SITE);
    expect(two['site-links']).toMatchObject({ ok: true, params: { n: 2 } });
  });

  it('does not take a link to your own website for a cited source', () => {
    expect(byId(article([body]), SITE)['geo-citations'].params).toEqual({ n: 1 });
    const own = article(['[a](https://site.example/a/)']);
    expect(byId(own, SITE)['geo-citations']).toMatchObject({ ok: false, params: { n: 0 } });
  });

  it('keeps asking for link ideas when there is no website', () => {
    for (const url of [undefined, 'not a url']) {
      const out = byId(article([body]), url);
      expect(out['internal-links']).toBeDefined();
      expect(out['site-links']).toBeUndefined();
    }
  });
});

describe('answer boxes', () => {
  it('wants two short ones', () => {
    expect(byId(article(['> One answer.', 'Text.']))['geo-boxes']).toMatchObject({
      ok: false,
      params: { n: 1 },
    });
    expect(byId(article(['> One answer.', 'Text.\n\n> Two.']))['geo-boxes']).toMatchObject({
      ok: true,
      params: { n: 2 },
    });
  });

  it('does not count a box too long to be quoted', () => {
    expect(byId(article([`> ${para(61)}`, '> Short.']))['geo-boxes'].params).toEqual({ n: 1 });
  });

  it('asks for only one in an article with a single section', () => {
    expect(byId(article(['> One answer.']))['geo-boxes'].ok).toBe(true);
  });
});

describe('lists and tables', () => {
  const long = para(320);

  it('wants one in a long article', () => {
    expect(byId(article([long]))['geo-scannable']).toMatchObject({ ok: false, params: { n: 0 } });
    expect(byId(article([long, '- one\n- two']))['geo-scannable'].ok).toBe(true);
    expect(
      byId(article([long, '| a | b |\n| --- | --- |\n| 1 | 2 |']))['geo-scannable'],
    ).toMatchObject({ ok: true, params: { n: 1 } });
  });

  it('does not ask a short article for one', () => {
    expect(byId(article(['Text.']))['geo-scannable'].ok).toBe(true);
  });
});
