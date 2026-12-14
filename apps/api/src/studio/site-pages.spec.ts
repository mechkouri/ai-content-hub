import {
  addSiteLinks,
  insertInternalLinks,
  parseInternalLinks,
  sitePages,
  slugLinks,
} from './site-pages';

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

  it('finds links by itself from the page addresses, ignoring accents and plurals', () => {
    const pages = [
      `${S}/contact-normes-haccp/`,
      `${S}/haccp-temperature-guide/`,
      `${S}/tracabilite-haccp/`,
      `${S}/tableau-de-bord-normes-haccp/`,
      `${S}/haccp-boulangerie/`,
      `${S}/demande-une-demo-haccp/`,
      `${S}/politique-de-confidentialite/`,
      `${S}/eau-potable-guide-haccp/`,
    ];
    const found = slugLinks(pages, [
      'Les Températures et la traçabilité sur le tableau de bord, en boulangeries. Contact, démo.',
    ]);
    expect(found).toEqual([
      { url: `${S}/haccp-temperature-guide/`, anchorText: 'Températures' },
      { url: `${S}/tracabilite-haccp/`, anchorText: 'traçabilité' },
      { url: `${S}/tableau-de-bord-normes-haccp/`, anchorText: 'tableau de bord' },
      { url: `${S}/haccp-boulangerie/`, anchorText: 'boulangeries' },
      { url: `${S}/demande-une-demo-haccp/`, anchorText: 'démo' },
    ]);
    expect(slugLinks(pages, ['Rien à voir ici.'])).toEqual([]);
  });

  it('never places more than five links in an article', () => {
    const sections = Array.from({ length: 6 }, (_, i) => ({ heading: 'h', body: `word${i}` }));
    const links = sections.map((s, i) => ({ url: `${S}/${i}/`, anchorText: s.body }));
    const out = insertInternalLinks({ sections }, links);
    expect(out.sections.filter((s) => s.body.includes('](')).length).toBe(5);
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

describe('adding links to an article that already exists', () => {
  const pages = [`${S}/temperature/`, `${S}/tracabilite/`, `${S}/boulangerie/`];
  const article = (body: string) => ({ sections: [{ heading: 'A', body }] });

  it('links pages named in the text and counts what it added', () => {
    const out = addSiteLinks(article('La température en boulangerie.'), pages);
    expect(out.added).toBe(2);
    expect(out.article.sections[0].body).toBe(
      `La [température](${S}/temperature/) en [boulangerie](${S}/boulangerie/).`,
    );
  });

  it('never links a page twice, and keeps to two links per section counting those there', () => {
    const body = `Voir [ici](${S}/temperature/). Température, traçabilité, boulangerie.`;
    const out = addSiteLinks(article(body), pages);
    expect(out.added).toBe(1);
    expect(out.article.sections[0].body).toContain(`[traçabilité](${S}/tracabilite/)`);
    expect(addSiteLinks(out.article, pages).added).toBe(0);
  });
});
