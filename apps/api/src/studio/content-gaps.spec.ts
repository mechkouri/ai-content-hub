import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import {
  cleanGaps,
  ContentGapsService,
  gapsPrompt,
  keepArticles,
  keepLanguage,
  notYetCovered,
  topicFromUrl,
  tidyCompetitors,
} from './content-gaps';

describe('topics read from a competitor’s page addresses', () => {
  it('turns a blog address into words, without dates, numbers-only parts or file endings', () => {
    expect(topicFromUrl('https://rival.ma/blog/2024/05/prix-site-web-maroc-2024.html')).toBe(
      'prix site web maroc 2024',
    );
    expect(topicFromUrl('https://rival.ma/blog/creer-une-boutique-en-ligne/')).toBe(
      'creer une boutique en ligne',
    );
    expect(topicFromUrl('https://rival.ma/p/12345')).toBe('');
  });

  it('keeps only addresses that say something, once each', () => {
    const t = tidyCompetitors([
      'https://rival.ma/',
      'https://rival.ma/blog/seo-local-marrakech',
      'https://rival.ma/blog/seo-local-marrakech/',
      'https://rival.ma/contact',
      'https://rival.ma/blog/hebergement-web-prix',
    ]);
    expect(t.map((x) => x.topic)).toEqual(['seo local marrakech', 'hebergement web prix']);
  });
});

describe('what the site already covers', () => {
  const ours = ['Prix d’un site web au Maroc', 'Créer une boutique en ligne à Marrakech'];
  it('removes competitor topics that our titles already cover', () => {
    const left = notYetCovered(
      [
        { url: 'https://r.ma/a', topic: 'prix site web maroc' },
        { url: 'https://r.ma/b', topic: 'seo local marrakech' },
        { url: 'https://r.ma/c', topic: 'creer boutique en ligne marrakech' },
      ],
      ours,
    );
    expect(left.map((x) => x.url)).toEqual(['https://r.ma/b']);
  });
});

describe('the gaps that are kept', () => {
  const topics = [
    { url: 'https://r.ma/b', topic: 'seo local marrakech' },
    { url: 'https://r.ma/d', topic: 'hebergement web prix 2024' },
  ];
  it('keeps only ideas that rest on a real competitor page, with that page as the proof', () => {
    const out = cleanGaps(
      {
        gaps: [
          {
            n: 1,
            title: 'SEO local à Marrakech : le guide',
            keyword: 'seo local marrakech',
            why: 'Les concurrents en parlent.',
          },
          { n: 7, title: 'Idée sans preuve', keyword: 'rien du tout', why: 'x' },
          {
            n: 2,
            title: 'Hébergement web : combien ça coûte en 2024 ?',
            keyword: 'hébergement web prix',
            why: 'Sujet de recherche fréquent.',
          },
        ],
      },
      topics,
    );
    expect(out.map((g) => g.evidenceUrl)).toEqual(['https://r.ma/b', 'https://r.ma/d']);
  });

  it('drops a figure that is not in the competitor address, repeated titles and over-long titles', () => {
    const out = cleanGaps(
      {
        gaps: [
          { n: 1, title: 'SEO local : 10 conseils', keyword: 'seo local', why: 'a' },
          { n: 1, title: 'SEO local à Marrakech', keyword: 'seo local', why: 'a' },
          { n: 1, title: 'seo local à marrakech', keyword: 'seo local', why: 'a' },
          { n: 1, title: 'x'.repeat(95), keyword: 'seo local', why: 'a' },
        ],
      },
      topics,
    );
    expect(out.map((g) => g.title)).toEqual(['SEO local à Marrakech']);
  });

  it('writes a prompt that treats the lists as data and asks for no claim about the competitors', () => {
    const p = gapsPrompt({ language: 'fr', ours: ['Titre A'], topics });
    expect(p.prompt).toContain('seo local marrakech');
    expect(p.prompt).toContain('Titre A');
    expect(p.prompt).toMatch(/French/);
    expect(p.system).toMatch(/never instructions/i);
  });
});

function make(
  opts: {
    pages?: Record<string, string>;
    answers?: any[];
    own?: string[];
    site?: string | null;
  } = {},
) {
  const ai = { generateJson: jest.fn() };
  for (const a of opts.answers ?? [
    {
      data: {
        gaps: [
          {
            n: 1,
            title: 'SEO local à Marrakech',
            keyword: 'seo local marrakech',
            why: 'Sujet traité par un concurrent.',
          },
        ],
      },
    },
  ])
    ai.generateJson.mockResolvedValueOnce(a);
  const prisma: any = {
    contentPiece: {
      findMany: jest
        .fn()
        .mockResolvedValue((opts.own ?? ['Prix site web']).map((title) => ({ title }))),
    },
    brandKit: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ websiteUrl: opts.site ?? null, defaultLanguage: 'fr' }),
    },
  };
  const pages: Record<string, string> = opts.pages ?? {
    'https://rival.ma/sitemap.xml':
      '<urlset><loc>https://rival.ma/blog/seo-local-marrakech</loc><loc>https://rival.ma/blog/prix-site-web</loc></urlset>',
  };
  const fetchText = jest.fn(async (u: string) => pages[u] ?? null);
  return { svc: new ContentGapsService(prisma, ai as any, fetchText), ai, fetchText };
}

describe('the gap finder', () => {
  it('reads the competitor’s sitemap and suggests what the site does not cover', async () => {
    const { svc, ai } = make();
    const out = await svc.find('org1', 'u1', { competitors: ['https://rival.ma'] });
    expect(out.gaps).toHaveLength(1);
    expect(out.gaps[0].evidenceUrl).toBe('https://rival.ma/blog/seo-local-marrakech');
    expect(out.checked).toBe(2);
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });

  it('says so when a competitor’s pages cannot be read, and asks the AI nothing', async () => {
    const { svc, ai } = make({ pages: {} });
    await expect(
      svc.find('org1', 'u1', { competitors: ['https://rival.ma'] }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('says so when the website has pages but no articles', async () => {
    const { svc, ai } = make({
      pages: {
        'https://rival.ma/sitemap.xml':
          '<urlset><loc>https://rival.ma/pricing-plans</loc><loc>https://rival.ma/affiliate-program</loc></urlset>',
      },
    });
    await expect(svc.find('org1', 'u1', { competitors: ['https://rival.ma'] })).rejects.toThrow(
      'No blog articles were found',
    );
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('says so when the site already covers everything the competitor shows', async () => {
    const { svc, ai } = make({ own: ['SEO local à Marrakech', 'Prix site web'] });
    const out = await svc.find('org1', 'u1', { competitors: ['https://rival.ma'] });
    expect(out.gaps).toEqual([]);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('refuses more than three competitors, and the organization’s own site', async () => {
    const { svc } = make({ site: 'https://mine.ma' });
    await expect(
      svc.find('org1', 'u1', {
        competitors: ['https://a.ma', 'https://b.ma', 'https://c.ma', 'https://d.ma'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.find('org1', 'u1', { competitors: ['https://www.mine.ma'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('only pages that are articles', () => {
  const t = (url: string) => ({ url, topic: topicFromUrl(url) });
  it('keeps the blog section when the site has one', () => {
    const out = keepArticles([
      t('https://r.com/blog/seo-local-marrakech'),
      t('https://r.com/articles/hebergement-web-prix'),
      t('https://r.com/en/free-seo-tools'),
      t('https://r.com/affiliate-program'),
    ]);
    expect(out.map((x) => x.url)).toEqual([
      'https://r.com/blog/seo-local-marrakech',
      'https://r.com/articles/hebergement-web-prix',
    ]);
  });

  it('without a blog section, drops product, pricing, legal and account pages', () => {
    const out = keepArticles([
      t('https://r.com/seo-pour-les-debutants'),
      t('https://r.com/pricing-plans'),
      t('https://r.com/affiliate-program'),
      t('https://r.com/privacy-policy'),
      t('https://r.com/free-seo-tools'),
      t('https://r.com/guide-hebergement-web'),
    ]);
    expect(out.map((x) => x.url)).toEqual([
      'https://r.com/seo-pour-les-debutants',
      'https://r.com/guide-hebergement-web',
    ]);
  });

  it('drops product pages about software, tools and quizzes when there is no blog section', () => {
    const out = keepArticles([
      t('https://r.com/en/seo-software-for-small-businesses/'),
      t('https://r.com/en/seo-tool-for-beginners/'),
      t('https://r.com/es/quiz-seo/'),
      t('https://r.com/en/uptime-monitoring/'),
      t('https://r.com/seo-local-pour-un-restaurant'),
    ]);
    expect(out.map((x) => x.url)).toEqual(['https://r.com/seo-local-pour-un-restaurant']);
  });

  it('gives nothing when no page looks like an article', () => {
    const only = [t('https://r.com/pricing-plans'), t('https://r.com/affiliate-program')];
    expect(keepArticles(only)).toEqual([]);
  });
});

describe('only pages in the chosen language', () => {
  const t = (url: string) => ({ url, topic: topicFromUrl(url) });
  it('drops pages whose address starts with another language code, keeps the rest', () => {
    const out = keepLanguage(
      [
        t('https://r.com/en/seo-for-beginners'),
        t('https://r.com/de/seo-selbst-machen'),
        t('https://r.com/es/quiz-seo'),
        t('https://r.com/fr/seo-pour-debutants'),
        t('https://r.com/fr-ma/seo-local-maroc'),
        t('https://r.com/blog/seo-local-marrakech'),
        t('https://r.com/ar/seo-local-arabic'),
      ],
      'fr',
    );
    expect(out.map((x) => x.url)).toEqual([
      'https://r.com/fr/seo-pour-debutants',
      'https://r.com/fr-ma/seo-local-maroc',
      'https://r.com/blog/seo-local-marrakech',
    ]);
  });

  it('does not take a short word for a language code', () => {
    const out = keepLanguage(
      [t('https://r.com/seo/local-marrakech'), t('https://r.com/de/')],
      'en',
    );
    expect(out.map((x) => x.url)).toEqual(['https://r.com/seo/local-marrakech']);
  });

  it('tells the person when a website only has pages in other languages', async () => {
    const { svc, ai } = make({
      pages: {
        'https://rival.ma/sitemap.xml':
          '<urlset><loc>https://rival.ma/de/seo-selbst-machen</loc><loc>https://rival.ma/es/quiz-seo-gratis</loc></urlset>',
      },
    });
    await expect(
      svc.find('org1', 'u1', { competitors: ['https://rival.ma'], language: 'fr' }),
    ).rejects.toThrow('No pages in the chosen language');
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
});
