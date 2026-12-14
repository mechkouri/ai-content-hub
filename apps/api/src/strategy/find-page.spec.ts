import { findPage, sitemapUrls } from './find-page';

const urls = [
  'https://a.example/',
  'https://a.example/fiche-de-reception-marchandises/',
  'https://a.example/blog/plan-de-maitrise-sanitaire/',
  'https://a.example/blog/plan-de-maitrise-sanitaire-exemple-pdf-gratuit/',
  'https://a.example/contact/',
];

describe('finding the page for a search', () => {
  it('matches the words of the address, without accents or small words', () => {
    expect(findPage('fiche de réception', urls)).toBe(urls[1]);
  });

  it('prefers the shorter address when two match as well', () => {
    expect(findPage('plan de maitrise sanitaire', urls)).toBe(urls[2]);
  });

  it('says nothing when no address is about the search', () => {
    expect(findPage('capteur chaleur sans contact', urls)).toBeNull();
    expect(findPage('de la', urls)).toBeNull();
  });

  it('lists the pages of a sitemap, and the other sitemaps of an index', () => {
    const xml = `<sitemapindex><sitemap><loc>https://a.example/post-sitemap.xml</loc></sitemap></sitemapindex>`;
    expect(sitemapUrls(xml)).toEqual({ pages: [], maps: ['https://a.example/post-sitemap.xml'] });
    const pages = `<urlset><url><loc> https://a.example/x?a=1&amp;b=2 </loc></url></urlset>`;
    expect(sitemapUrls(pages)).toEqual({ pages: ['https://a.example/x?a=1&b=2'], maps: [] });
  });
});
