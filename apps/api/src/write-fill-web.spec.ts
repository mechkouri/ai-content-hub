/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { fillFor } = require('../../web/src/lib/create-flow') as {
  fillFor: (
    topic: string,
    docs: Doc[],
    website: string | null,
  ) => { sourceId: string } | { link: string } | null;
};

interface Doc {
  id: string;
  title: string;
  url: string | null;
  _count: { facts: number };
}

const doc = (id: string, title: string, url: string | null = null, facts = 5): Doc => ({
  id,
  title,
  url,
  _count: { facts },
});

const docs = [
  doc('cv', 'CV_Said.pdf'),
  doc('steps', 'Normes HACCP : 7 étapes simples pour un suivi serein'),
  doc('check', 'Inspection sanitaire en restauration : le contrôle'),
];

describe('filling the form for a new article', () => {
  it('uses the saved document that shares the most words with the subject', () => {
    expect(fillFor('plan de maitrise sanitaire', docs, 'https://site.example')).toEqual({
      sourceId: 'check',
    });
    expect(fillFor('Étapes du suivi HACCP', docs, null)).toEqual({ sourceId: 'steps' });
  });

  it('ignores little words and documents with no details', () => {
    expect(fillFor('pour vous', docs, null)).toBeNull();
    expect(fillFor('sanitaire', [doc('empty', 'Guide sanitaire', null, 0)], null)).toBeNull();
  });

  it('falls back to the business website, reusing it when it was already read', () => {
    expect(fillFor('boulangerie', docs, 'https://site.example')).toEqual({
      link: 'https://site.example',
    });
    const read = [...docs, doc('home', 'Accueil', 'https://www.site.example/')];
    expect(fillFor('boulangerie', read, 'https://site.example')).toEqual({ sourceId: 'home' });
  });

  it('leaves the form to the person when there is nothing to use', () => {
    expect(fillFor('boulangerie', [], null)).toBeNull();
    expect(fillFor('boulangerie', [], 'not an address')).toBeNull();
  });

  it('always takes back the details the person wrote for that very subject', () => {
    const own = [...docs, doc('other', 'Lait cru et lait frais'), doc('mine', 'Tri du lait')];
    expect(fillFor('  tri du LAIT ', own, null)).toEqual({ sourceId: 'mine' });
  });
});
