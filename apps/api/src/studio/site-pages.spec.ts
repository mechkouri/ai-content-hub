import { insertInternalLinks, parseInternalLinks, sitePages } from './site-pages';

const urlset = (...urls: string[]) =>
  `<?xml version="1.0"?><urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>`;
const index = (...urls: string[]) =>
  `<sitemapindex>${urls.map((u) => `<sitemap><loc>${u}</loc></sitemap>`).join('')}</sitemapindex>`;
const from = (files: Record<string, string>) => async (url: string) => files[url] ?? null;
const S = 'https://site.example';

describe('the pages of a website, from its sitemap', () => {
  it('lists real pages of the same site and leaves out the home page, archives and files', async () => {
    const pages = await sitePages(
      `${S}/about`,
      from({
        [`${S}/sitemap.xml`]: urlset(
          `${S}/`,
          `${S}/haccp-temperature/`,
          `${S}/category/news/`,
          `${S}/tag/x/`,
          `${S}/author/bob/`,
          `${S}/photo.jpg`,
          'https://other.example/page/',
          `${S}/tracabilite-haccp/`,
        ),
      }),
    );
    expect(pages).toEqual([`${S}/haccp-temperature/`, `${S}/tracabilite-haccp/`]);
  });

  it('follows a sitemap index, pages before posts, and only on the same site', async () => {
    const seen: string[] = [];
    const files: Record<string, string> = {
      [`${S}/sitemap_index.xml`]: index(
        `${S}/post-sitemap.xml`,
        'https://evil.example/s.xml',
        `${S}/page-sitemap.xml`,
      ),
      [`${S}/post-sitemap.xml`]: urlset(`${S}/a-post/`),
      [`${S}/page-sitemap.xml`]: urlset(`${S}/a-page/`),
    };
    const pages = await sitePages(S, async (u) => {
      seen.push(u);
      return files[u] ?? null;
    });
    expect(pages).toEqual([`${S}/a-page/`, `${S}/a-post/`]);
    expect(seen).not.toContain('https://evil.example/s.xml');
  });

  it('is empty without a website, a sitemap, or when reading fails', async () => {
    expect(await sitePages(undefined, from({}))).toEqual([]);
    expect(await sitePages('not a url', from({}))).toEqual([]);
    expect(await sitePages(S, from({}))).toEqual([]);
    expect(
      await sitePages(S, async () => {
        throw new Error('down');
      }),
    ).toEqual([]);
  });

  it('keeps at most sixty', async () => {
    const many = Array.from({ length: 100 }, (_, i) => `${S}/p-${i}/`);
    expect(await sitePages(S, from({ [`${S}/sitemap.xml`]: urlset(...many) }))).toHaveLength(60);
  });
});

describe('links to the website’s own pages', () => {
  const allowed = [`${S}/temperature/`, `${S}/tracabilite/`];

  it('accepts only addresses that are really in the sitemap, once each, at most five', () => {
    expect(
      parseInternalLinks(
        [
          { url: `${S}/temperature`, anchorText: 'températures' },
          { url: `${S}/invented/`, anchorText: 'x' },
          { url: `${S}/temperature/`, anchorText: 'again' },
          { url: `${S}/tracabilite/`, anchorText: '' },
          null,
        ],
        allowed,
      ),
    ).toEqual([{ url: `${S}/temperature/`, anchorText: 'températures' }]);
    expect(parseInternalLinks('x', allowed)).toEqual([]);
  });

  const article = () => ({
    sections: [
      { heading: 'A', body: 'Les températures et la traçabilité.\n\n> Les températures.' },
      { heading: 'B', body: 'Encore la traçabilité ici.' },
    ],
  });

  it('links words that are in the text and never adds new text', () => {
    const out = insertInternalLinks(article(), [
      { url: `${S}/temperature/`, anchorText: 'températures' },
      { url: `${S}/tracabilite/`, anchorText: 'traçabilité' },
      { url: `${S}/missing/`, anchorText: 'absent words' },
    ]);
    expect(out.sections[0].body).toBe(
      `Les [températures](${S}/temperature/) et la [traçabilité](${S}/tracabilite/).\n\n> Les températures.`,
    );
    expect(out.sections[1].body).toBe('Encore la traçabilité ici.');
  });

  it('puts at most two in one section', () => {
    const out = insertInternalLinks({ sections: [{ heading: 'A', body: 'one two three' }] }, [
      { url: `${S}/1/`, anchorText: 'one' },
      { url: `${S}/2/`, anchorText: 'two' },
      { url: `${S}/3/`, anchorText: 'three' },
    ]);
    expect(out.sections[0].body).toBe(`[one](${S}/1/) [two](${S}/2/) three`);
  });
});
