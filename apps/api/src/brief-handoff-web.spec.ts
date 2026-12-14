const brief = require('../../web/src/lib/seo-brief') as {
  saveBriefHandoff: (s: any, keyword: string, b: any) => void;
  readBriefHandoff: (s: any, keyword: string) => any;
  writeBriefLink: (title: string, keyword: string) => string;
};
const flow = require('../../web/src/lib/create-flow') as {
  draftOptions: (kind: string, s: any, brief?: any) => Record<string, unknown>;
  DEFAULT_SETTINGS: any;
};

const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

const B = {
  title: 'Normes HACCP : 7 étapes',
  metaDescription: 'Normes HACCP trop complexes ?',
  relatedKeywords: ['traçabilité', 'plan de nettoyage'],
  outline: [
    { level: 2, heading: 'Que sont les normes ?' },
    { level: 3, heading: 'Origine' },
  ],
};

describe('handing a prepared brief to the article writer', () => {
  it('passes the brief on once, for the same keyword only', () => {
    const s = store();
    brief.saveBriefHandoff(s, 'normes HACCP', B);
    expect(brief.readBriefHandoff(s, 'autre mot')).toBeNull();
    brief.saveBriefHandoff(s, 'normes HACCP', B);
    expect(brief.readBriefHandoff(s, 'Normes  haccp')).toMatchObject({ title: B.title });
  });

  it('ignores a damaged or foreign entry', () => {
    const s = store();
    s.setItem('aich.briefHandoff', '{oops');
    expect(brief.readBriefHandoff(s, 'x')).toBeNull();
    s.setItem(
      'aich.briefHandoff',
      JSON.stringify({ keyword: 'x', brief: { title: 5, outline: 'no' } }),
    );
    expect(brief.readBriefHandoff(s, 'x')).toBeNull();
  });

  it('works without storage', () => {
    expect(() => brief.saveBriefHandoff(null, 'x', B)).not.toThrow();
    expect(brief.readBriefHandoff(null, 'x')).toBeNull();
  });

  it('opens the writer with the brief flag', () => {
    expect(brief.writeBriefLink('Titre', 'mot clé')).toContain('brief=1');
    expect(brief.writeBriefLink('Titre', 'mot clé')).toContain('keyword=mot+cl%C3%A9');
  });

  it('adds the brief to an article request, and to nothing else', () => {
    const settings = { ...flow.DEFAULT_SETTINGS, keyword: 'normes HACCP' };
    const article = flow.draftOptions('ARTICLE', settings, B);
    expect(article).toMatchObject({
      primaryKeyword: 'normes HACCP',
      seoTitle: B.title,
      metaDescription: B.metaDescription,
      relatedKeywords: B.relatedKeywords,
      outline: B.outline,
    });
    expect(flow.draftOptions('INSTAGRAM', settings, B)).not.toHaveProperty('outline');
    expect(flow.draftOptions('ARTICLE', settings)).not.toHaveProperty('outline');
  });
});
