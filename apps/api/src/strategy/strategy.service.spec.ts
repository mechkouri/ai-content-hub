import { UnsafeUrlError } from '../sources/safe-fetch';
import { StrategyService } from './strategy.service';

const answer = {
  summary: 's',
  clusters: [{ name: 'c', intent: 'local', keywords: ['bakery casablanca'] }],
  articles: [{ title: 'Best bakery', keyword: 'best bakery', intent: 'local', priority: 1 }],
  quickWins: [],
};

const play = {
  name: 'Answer real questions',
  type: 'aeo',
  goal: 'Be quoted',
  why: 'Customers ask first',
  steps: ['List ten questions', 'Grow traffic by 300%'],
  content: ['How to keep bread fresh'],
  measure: 'Search Console',
  effort: 'low',
  when: 'month',
};
const plays = { strategies: [play, play, { ...play, name: '' }], gaps: ['Delivery'] };

function make(fetch: (url: string) => Promise<any>, sitemap: string | null = null) {
  const prisma = {
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Atlas' }) },
    contentPiece: { findMany: jest.fn().mockResolvedValue([]) },
    source: {
      findFirst: jest.fn().mockResolvedValue({
        title: 'Menu',
        summary: 'Sourdough every morning',
        originalText: 'We bake sourdough.',
        facts: [{ value: 'Open since sunrise' }],
      }),
    },
  };
  const ai = {
    generateJson: jest.fn(async (_ctx: unknown, o: any) => ({
      data: o.schema.parse(o.system.includes('STRATEGIES') ? plays : answer),
      model: 'fake',
      provider: 'fake',
    })),
  };
  const service = new StrategyService(
    prisma as any,
    { fetch } as any,
    ai as any,
    async () => sitemap,
  );
  return { service, prisma, ai };
}

describe('StrategyService', () => {
  const input = { business: 'A bakery in Casablanca', language: 'en' as const };

  it('only reads this organization and uses the website as context', async () => {
    const { service, prisma, ai } = make(async () => ({
      finalUrl: 'https://a.example/',
      contentType: 'text/html',
      body: '<html><head><title>Atlas Bakery</title></head><body><h1>Bread</h1></body></html>',
    }));
    const out = await service.plan('org1', 'u1', { ...input, website: 'https://a.example' });
    expect(out.site?.url).toBe('https://a.example/');
    expect(out.siteError).toBeNull();
    expect(prisma.contentPiece.findMany.mock.calls[0][0].where.organizationId).toBe('org1');
    expect(ai.generateJson.mock.calls[0][1].prompt).toContain('Atlas Bakery');
  });

  it('still makes a plan when the website cannot be checked', async () => {
    const { service } = make(async () => {
      throw new UnsafeUrlError('private');
    });
    const out = await service.plan('org1', 'u1', { ...input, website: 'http://localhost' });
    expect(out.site).toBeNull();
    expect(out.siteError).toMatch(/not allowed/);
    expect(out.articles).toHaveLength(1);
  });

  it('uses the chosen document and competitors, and returns detailed strategies', async () => {
    const { service, prisma, ai } = make(async (url) => {
      if (url.includes('hidden')) throw new UnsafeUrlError('private');
      return {
        finalUrl: url,
        contentType: 'text/html',
        body: '<html><head><title>Rival Bakery</title></head><body><h1>Delivery</h1></body></html>',
      };
    });
    const out = await service.plan('org1', 'u1', {
      ...input,
      sourceId: 's1',
      competitors: ['https://rival.example/', 'https://hidden.example/'],
    });
    expect(prisma.source.findFirst.mock.calls[0][0].where).toEqual({
      id: 's1',
      organizationId: 'org1',
    });
    for (const call of ai.generateJson.mock.calls) {
      expect(call[1].prompt).toContain('Sourdough every morning');
      expect(call[1].prompt).toContain('Rival Bakery');
    }
    expect(out.competitors.map((c) => [c.title, !!c.error])).toEqual([
      ['Rival Bakery', false],
      ['', true],
    ]);
    expect(out.strategies).toHaveLength(1);
    expect(out.strategies[0].steps).toEqual(['List ten questions']);
    expect(out.gaps).toEqual(['Delivery']);
    expect(out.strategiesError).toBeNull();
  });

  it('keeps the plan when the strategies cannot be written', async () => {
    const { service, ai } = make(async () => ({}));
    const real = ai.generateJson.getMockImplementation()!;
    ai.generateJson.mockImplementation(async (ctx, o: any) => {
      if (o.system.includes('STRATEGIES')) throw new Error('busy');
      return real(ctx, o);
    });
    const out = await service.plan('org1', 'u1', input);
    expect(out.articles).toHaveLength(1);
    expect(out.strategies).toEqual([]);
    expect(out.strategiesError).toBe('busy');
  });

  it('checks several pages of the site and lists the ones it cannot read', async () => {
    const html =
      '<html><head><title>Atlas</title></head><body><a href="/a">a</a><a href="/b">b</a></body></html>';
    const { service, ai } = make(async (url) => {
      if (url.endsWith('/b')) throw new UnsafeUrlError('private');
      return { finalUrl: url, contentType: 'text/html', body: html };
    }, '<urlset><url><loc>https://a.example/a</loc></url></urlset>');
    const out = await service.auditSite('https://a.example/');
    expect(out.pages.map((p) => p.url)).toEqual(['https://a.example/', 'https://a.example/a']);
    expect(out.unreadable).toEqual(['https://a.example/b']);
    expect(out.hasSitemap).toBe(true);
    expect(out.duplicateTitles).toHaveLength(1);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
});

describe('more blog ideas', () => {
  it('asks for new topics only, scoped to this organization, and returns cleaned ideas', async () => {
    const { service, prisma, ai } = make(async () => {
      throw new Error('no fetch');
    });
    prisma.contentPiece.findMany.mockResolvedValue([{ title: 'Best bakery in town' }]);
    const out = await service.moreIdeas('org1', 'u1', {
      business: 'A bakery in Casablanca',
      language: 'en',
      knownTitles: ['Planned already'],
      knownKeywords: [],
    });
    expect(prisma.contentPiece.findMany.mock.calls[0][0].where.organizationId).toBe('org1');
    const asked = ai.generateJson.mock.calls[0][1];
    expect(asked.prompt).toContain('Planned already');
    expect(out.articles).toHaveLength(1);
    expect(out.articles[0].title).toBe('Best bakery');
    expect(out.articles[0].covered).toBe(true);
  });
});

describe('a plan in the wrong language', () => {
  const fr = { business: 'Une boulangerie à Casablanca', language: 'fr' as const };
  const english = {
    ...answer,
    summary:
      'Focus on local searches and show the main features of the bakery to the people of the city.',
  };
  const french = {
    ...answer,
    summary:
      'Mettez en avant les recherches locales et les produits de la boulangerie pour les gens de la ville.',
  };
  const replies = (plans: object[]) => {
    const { service, ai } = make(async () => {
      throw new Error('no site');
    });
    let n = 0;
    ai.generateJson.mockImplementation(async (_ctx: unknown, o: any) => ({
      data: o.schema.parse(
        o.system.includes('STRATEGIES') ? plays : plans[Math.min(n++, plans.length - 1)],
      ),
      model: 'fake',
      provider: 'fake',
    }));
    return { service, ai };
  };
  const planCalls = (ai: any) =>
    ai.generateJson.mock.calls.filter((c: any[]) => !c[1].system.includes('STRATEGIES'));

  it('is asked again once, firmly, in the right language', async () => {
    const { service, ai } = replies([english, french]);
    const out = await service.plan('org1', 'u1', fr);
    expect(out.summary).toBe(french.summary);
    const calls = planCalls(ai);
    expect(calls).toHaveLength(2);
    expect(calls[1][1].prompt).toMatch(/French/);
  });

  it('is not asked a third time', async () => {
    const { service, ai } = replies([english, english]);
    const out = await service.plan('org1', 'u1', fr);
    expect(out.summary).toBe(english.summary);
    expect(planCalls(ai)).toHaveLength(2);
  });

  it('is asked only once when the language is right', async () => {
    const { service, ai } = replies([french]);
    await service.plan('org1', 'u1', fr);
    expect(planCalls(ai)).toHaveLength(1);
  });
});

describe('the page behind a search', () => {
  const html = async (url: string) => ({
    finalUrl: url,
    contentType: 'text/html',
    body: '<html><body><a href="/contact/">Contact</a></body></html>',
  });

  it('is found in the sitemap, using no AI', async () => {
    const { service, ai } = make(
      html,
      '<urlset><loc>https://a.example/fiche-de-reception/</loc></urlset>',
    );
    expect(await service.pageFor('https://a.example', 'fiche de reception')).toEqual({
      url: 'https://a.example/fiche-de-reception/',
    });
    expect(ai.generateJson).not.toHaveBeenCalled();
  });

  it('asks for the sitemap a second time when the first answer is lost', async () => {
    const { service } = make(html);
    const sitemaps = jest
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue('<urlset><loc>https://a.example/fiche-de-reception/</loc></urlset>');
    Object.assign(service, { sitemaps });
    expect(await service.pageFor('https://a.example', 'fiche de reception')).toEqual({
      url: 'https://a.example/fiche-de-reception/',
    });
  });

  it('falls back to the links of the home page, and may find nothing', async () => {
    const { service } = make(html);
    expect(await service.pageFor('https://a.example', 'contact')).toEqual({
      url: 'https://a.example/contact/',
    });
    expect(await service.pageFor('https://a.example', 'logiciel haccp')).toEqual({ url: null });
  });
});
