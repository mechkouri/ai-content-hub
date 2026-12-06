const lib = require('../../web/src/lib/seo-brief') as {
  outlineText: (o: { level: 2 | 3; heading: string }[]) => string;
  briefToText: (b: any, keyword: string, labels: any) => string;
  briefLink: (k: string) => string;
};

describe('SEO brief helpers', () => {
  const outline = [
    { level: 2 as const, heading: 'Que sont les normes ?' },
    { level: 3 as const, heading: 'Origine' },
  ];

  it('writes the outline with sub-sections indented', () => {
    expect(lib.outlineText(outline)).toBe('H2: Que sont les normes ?\n  H3: Origine');
  });

  it('writes the whole brief as text', () => {
    const text = lib.briefToText(
      { title: 'T', metaDescription: 'D', relatedKeywords: ['a', 'b'], outline },
      'normes',
      {
        keyword: 'Keyword',
        title: 'Title',
        description: 'Description',
        related: 'Related',
        outline: 'Outline',
      },
    );
    expect(text).toBe(
      'Keyword: normes\nTitle: T\nDescription: D\nRelated: a, b\n\nOutline:\nH2: Que sont les normes ?\n  H3: Origine',
    );
  });

  it('builds a link that keeps accents and Arabic safe', () => {
    expect(lib.briefLink('plan de maîtrise')).toBe('/seo/brief?keyword=plan+de+ma%C3%AEtrise');
    expect(new URLSearchParams(lib.briefLink('خبز طازج').split('?')[1]).get('keyword')).toBe(
      'خبز طازج',
    );
    expect(lib.briefLink('x'.repeat(200)).length).toBeLessThan(120);
  });
});
