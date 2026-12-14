import { insertExternalLinks, parseExternalLinks, SourceCandidate } from './article-sources';

const article = (over: Record<string, unknown> = {}) => ({
  introduction: 'Intro mentions the DGCCRF early.',
  sections: [
    { heading: 'One', body: 'The DGCCRF checks kitchens.\n\n> Short answer one.' },
    { heading: 'Two', body: 'Plain text about temperature.' },
    { heading: 'Three', body: 'Plain text about cleaning.' },
  ],
  conclusion: 'Done with the ANSES.',
  faq: [{ question: 'Why?', answer: 'Because ANSES says so.' }],
  ...over,
});

const cand = (name: string, url: string, anchorText = name): SourceCandidate => ({
  name,
  url,
  anchorText,
});

describe('reading the links the writer proposes', () => {
  it('keeps well-formed web addresses and drops everything else', () => {
    expect(
      parseExternalLinks([
        cand('A', 'https://a.example/x'),
        cand('B', 'http://b.example'),
        cand('C', 'javascript:alert(1)'),
        cand('D', 'not a url'),
        { name: 'E' },
        null,
        cand('A again', 'https://a.example/x'),
      ]),
    ).toEqual([cand('A', 'https://a.example/x'), cand('B', 'http://b.example/')]);
    expect(parseExternalLinks(undefined)).toEqual([]);
    expect(parseExternalLinks('x')).toEqual([]);
  });

  it('keeps at most five', () => {
    const many = Array.from({ length: 9 }, (_, i) => cand(`S${i}`, `https://s${i}.example`));
    expect(parseExternalLinks(many)).toHaveLength(5);
  });
});

describe('adding verified links to an article', () => {
  it('links the first mention of the name inside a section, and nowhere else', () => {
    const out = insertExternalLinks(article(), [cand('DGCCRF', 'https://dgccrf.example/')], 'en');
    expect(out.sections[0].body).toContain(
      'The [DGCCRF](https://dgccrf.example/) checks kitchens.',
    );
    expect(out.introduction).toBe('Intro mentions the DGCCRF early.');
    expect(out.conclusion).toBe('Done with the ANSES.');
    expect(out.faq[0].answer).toBe('Because ANSES says so.');
  });

  it('puts at most one link in a section and none in the introduction, conclusion or FAQ', () => {
    const out = insertExternalLinks(
      article(),
      [
        cand('DGCCRF', 'https://dgccrf.example/'),
        cand('Eur-Lex', 'https://eur-lex.example/'),
        cand('ANSES', 'https://anses.example/'),
        cand('Service Public', 'https://sp.example/'),
      ],
      'en',
    );
    const links = (t: string) => (t.match(/\]\(https?:\/\//g) ?? []).length;
    for (const s of out.sections) expect(links(s.body)).toBeLessThanOrEqual(1);
    expect(out.sections.reduce((n: number, s: any) => n + links(s.body), 0)).toBe(3); // only 3 sections
    expect(links(out.introduction) + links(out.conclusion)).toBe(0);
  });

  it('adds a short "learn more" line when the name is not in the text, before the answer box', () => {
    const out = insertExternalLinks(
      article({ sections: [{ heading: 'One', body: 'Text.\n\n> Answer.' }] }),
      [cand('Eur-Lex', 'https://eur-lex.example/a')],
      'fr',
    );
    expect(out.sections[0].body).toBe(
      'Text.\n\nPour en savoir plus : [Eur-Lex](https://eur-lex.example/a).\n\n> Answer.',
    );
    const ar = insertExternalLinks(
      article({ sections: [{ heading: 'One', body: 'نص.' }] }),
      [cand('Eur-Lex', 'https://eur-lex.example/a')],
      'ar',
    );
    expect(ar.sections[0].body).toContain('للمزيد: [Eur-Lex](https://eur-lex.example/a).');
  });

  it('does not link inside an existing link, and does not link the same address twice', () => {
    const out = insertExternalLinks(
      article({
        sections: [
          { heading: 'One', body: 'See [the DGCCRF](https://old.example) page.' },
          { heading: 'Two', body: 'The DGCCRF again.' },
        ],
      }),
      [cand('DGCCRF', 'https://dgccrf.example/'), cand('DGCCRF', 'https://dgccrf.example/')],
      'en',
    );
    expect(out.sections[0].body).toBe('See [the DGCCRF](https://old.example) page.');
    expect(out.sections[1].body.match(/dgccrf\.example/g)).toHaveLength(1);
  });

  it('leaves the original article unchanged and copes with an article without sections', () => {
    const a = article();
    insertExternalLinks(a, [cand('DGCCRF', 'https://dgccrf.example/')], 'en');
    expect(a.sections[0].body).toBe('The DGCCRF checks kitchens.\n\n> Short answer one.');
    expect(
      insertExternalLinks(article({ sections: [] }), [cand('X', 'https://x.example')], 'en'),
    ).toBeTruthy();
    expect(insertExternalLinks(a, [], 'en')).toEqual(a);
  });
});
