export {};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/seo-plan') as {
  planToCsv: (plan: unknown, header: string[]) => string;
  writeArticleLink: (t: string, k: string) => string;
  reportToCsv: (report: unknown, words: unknown) => string;
  writtenArticle: (planned: unknown, pieces: unknown[]) => { id: string } | undefined;
  linkableArticles: (
    current: { id: string; language: string; title: string; keyword: string },
    pieces: unknown[],
    max?: number,
  ) => { piece: { id: string }; shared: string[] }[];
  sameKeywordArticles: (
    keyword: string,
    current: { id: string; language: string },
    pieces: unknown[],
  ) => { id: string }[];
};

describe('seo plan export', () => {
  const plan = {
    articles: [
      {
        priority: 1,
        title: '=HYPERLINK("x")',
        keyword: 'خبز "طازج"',
        intent: 'local',
        outline: ['a', 'b'],
      },
    ],
    clusters: [{ name: 'Bread', intent: 'local', keywords: ['@cmd'] }],
  };

  it('cannot run spreadsheet formulas and keeps quotes and Arabic', () => {
    const csv = lib.planToCsv(plan, ['p', 't', 'k', 'i', 'o']);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"'@cmd"`);
    expect(csv).toContain('"خبز ""طازج"""');
  });

  it('builds a link that keeps the topic and keyword intact', () => {
    const url = new URL(lib.writeArticleLink('A & B?', 'x=y'), 'http://h');
    expect(url.searchParams.get('topic')).toBe('A & B?');
    expect(url.searchParams.get('keyword')).toBe('x=y');
  });
});

describe('website check export', () => {
  it('lists every problem on every page, including repeated titles', () => {
    const csv = lib.reportToCsv(
      {
        problems: [{ id: 'meta', impact: 1, pages: ['https://a/1', 'https://a/2'] }],
        duplicateTitles: [{ title: '=1+1', pages: ['https://a/3'] }],
      },
      {
        header: ['p', 'problem', 'page'],
        problem: (id: string) => `name-${id}`,
        impact: (n: number) => `level-${n}`,
        sameTitle: 'Same title:',
      },
    );
    expect(csv.split('\r\n')).toEqual([
      '\uFEFF"p","problem","page"',
      '"level-1","name-meta","https://a/1"',
      '"level-1","name-meta","https://a/2"',
      '"level-2","Same title: =1+1","https://a/3"',
    ]);
  });
});

describe('planned articles already written', () => {
  const planned = { title: 'Évening French Courses', keyword: 'cours du soir Casablanca' };
  const piece = (over: Record<string, unknown>) => ({
    id: 'p1',
    kind: 'ARTICLE',
    title: 'Something else',
    primaryKeyword: null,
    ...over,
  });

  it('matches the focus keyword or the title, ignoring case and accents', () => {
    expect(
      lib.writtenArticle(planned, [piece({ primaryKeyword: 'Cours du Soir casablanca ' })])?.id,
    ).toBe('p1');
    expect(lib.writtenArticle(planned, [piece({ title: 'evening french courses' })])?.id).toBe(
      'p1',
    );
  });

  it('matches a long keyword that was shortened when the article was created', () => {
    const keyword = 'k'.repeat(100);
    expect(
      lib.writtenArticle({ title: 't', keyword }, [piece({ primaryKeyword: 'k'.repeat(80) })])?.id,
    ).toBe('p1');
  });

  it('ignores social posts, other articles and empty keywords', () => {
    expect(
      lib.writtenArticle(planned, [
        piece({ kind: 'FACEBOOK', primaryKeyword: planned.keyword }),
        piece({ primaryKeyword: 'cours du soir' }),
      ]),
    ).toBeUndefined();
    expect(
      lib.writtenArticle({ title: 'A', keyword: '' }, [piece({ primaryKeyword: '' })]),
    ).toBeUndefined();
  });
});

describe('articles competing for one search', () => {
  const me = { id: 'me', language: 'fr' };
  const piece = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    kind: 'ARTICLE',
    language: 'fr',
    primaryKeyword: 'Cours du soir',
    ...over,
  });

  it('finds other articles with the same keyword in the same language', () => {
    const found = lib.sameKeywordArticles(' cours du SOIR ', me, [
      piece('me'),
      piece('a'),
      piece('english', { language: 'en' }),
      piece('post', { kind: 'FACEBOOK' }),
      piece('other', { primaryKeyword: 'cours du matin' }),
    ]);
    expect(found.map((p) => p.id)).toEqual(['a']);
  });

  it('says nothing without a keyword', () => {
    expect(lib.sameKeywordArticles('  ', me, [piece('a', { primaryKeyword: null })])).toEqual([]);
  });
});

describe('articles worth linking to', () => {
  const me = {
    id: 'me',
    language: 'fr',
    title: 'Cours de français du soir',
    keyword: 'cours du soir',
  };
  const piece = (id: string, title: string, over: Record<string, unknown> = {}) => ({
    id,
    title,
    kind: 'ARTICLE',
    language: 'fr',
    primaryKeyword: null,
    ...over,
  });

  it('lists close topics, best match first, without rivals, other languages or posts', () => {
    const found = lib.linkableArticles(me, [
      piece('me', 'Cours de français du soir'),
      piece('weak', 'Apprendre le français vite'),
      piece('best', 'Cours de français pour adultes', { primaryKeyword: 'cours de français' }),
      piece('rival', 'Autre texte', { primaryKeyword: 'Cours du soir' }),
      piece('english', 'French evening courses', { language: 'en' }),
      piece('post', 'Cours de français', { kind: 'FACEBOOK' }),
      piece('none', 'Recette de couscous'),
    ]);
    expect(found.map((m) => m.piece.id)).toEqual(['best', 'weak']);
  });

  it('keeps at most the asked number and says nothing without topic words', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => piece(id, 'Cours de français'));
    expect(lib.linkableArticles(me, many, 2)).toHaveLength(2);
    expect(lib.linkableArticles({ ...me, title: 'Un', keyword: '' }, many)).toEqual([]);
  });
});

describe('writing an article from a strategy', () => {
  const { strategyArticleLink } = require('../../web/src/lib/seo-plan') as {
    strategyArticleLink: (title: string, s: unknown) => string;
  };
  const strategy = {
    type: 'aeo',
    goal: 'Be quoted for 7 questions',
    steps: ['Open with a short answer', 'x'.repeat(600)],
  };

  it('carries the goal and steps as writing instructions, without figures', () => {
    const params = new URL(strategyArticleLink('Titre', strategy), 'https://a.example')
      .searchParams;
    expect(params.get('topic')).toBe('Titre');
    const instructions = params.get('instructions')!;
    expect(instructions).toContain('Be quoted for questions');
    expect(instructions).toContain('Open with a short answer');
    expect(instructions).not.toMatch(/\d/);
    expect(instructions.length).toBeLessThanOrEqual(500);
  });
});

describe('the weekly list', () => {
  const { weeklyItems } = require('../../web/src/lib/seo-plan') as {
    weeklyItems: (plan: unknown) => { title: string }[];
  };
  const s = (content: string[]) => ({ goal: 'g', steps: ['x'], content });

  it('takes the strategies in turn, and falls back to the planned articles', () => {
    const plan = { strategies: [s(['A one', 'A two']), s(['B one'])], articles: [] };
    expect(weeklyItems(plan).map((i) => i.title)).toEqual(['A one', 'B one', 'A two']);
    expect(weeklyItems({ articles: [{ title: 'Planned' }] })[0].title).toBe('Planned');
    expect(weeklyItems({ articles: [{ title: 'Bakery in [city]' }] })).toEqual([]);
  });
});

describe('writing a planned article from the plan document', () => {
  const lib = require('../../web/src/lib/seo-plan') as {
    writeArticleLink: (t: string, k: string, from?: unknown) => string;
    strategyArticleLink: (title: string, s: unknown, from?: unknown) => string;
  };
  const params = (link: string) => new URL(link, 'https://a.example').searchParams;
  const doc = '705ba23a-3044-4109-9b13-89de74c0f328';

  it('carries the plan document and language', () => {
    const p = params(lib.writeArticleLink('Titre', 'mot', { sourceId: doc, language: 'fr' }));
    expect(p.get('sourceId')).toBe(doc);
    expect(p.get('language')).toBe('fr');
    expect(p.get('topic')).toBe('Titre');
  });

  it('leaves them out when the plan has none', () => {
    const p = params(lib.writeArticleLink('Titre', 'mot', { sourceId: '', language: '' }));
    expect(p.has('sourceId')).toBe(false);
    expect(p.has('language')).toBe(false);
  });

  it('carries them from a strategy too', () => {
    const s = { goal: 'g', steps: ['x'] };
    const p = params(lib.strategyArticleLink('Titre', s, { sourceId: doc, language: 'ar' }));
    expect(p.get('sourceId')).toBe(doc);
    expect(p.get('language')).toBe('ar');
    expect(p.get('instructions')).toBe('g x');
  });
});
