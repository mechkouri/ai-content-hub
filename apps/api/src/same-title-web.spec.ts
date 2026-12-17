/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { sameTitleIds } = require('../../web/src/lib/same-title') as {
  sameTitleIds: (
    list: { id: string; kind: string; language: string; title: string }[],
  ) => Set<string>;
};

const titled = (id: string, title: string, language = 'fr', kind = 'ARTICLE') => ({
  id,
  title,
  language,
  kind,
});

describe('articles that share a title', () => {
  it('finds them, ignoring capitals, accents, punctuation and spacing', () => {
    const ids = sameTitleIds([
      titled('a', 'Réussir votre inspection : le guide'),
      titled('b', '  reussir votre  INSPECTION le guide!'),
      titled('c', 'Un autre sujet'),
    ]);
    expect([...ids].sort()).toEqual(['a', 'b']);
  });

  it('leaves translations and social posts alone', () => {
    const ids = sameTitleIds([
      titled('a', 'HACCP'),
      titled('b', 'HACCP', 'en'),
      titled('c', 'HACCP', 'fr', 'FACEBOOK'),
    ]);
    expect(ids.size).toBe(0);
  });

  it('tells Arabic titles apart and ignores empty ones', () => {
    const ids = sameTitleIds([
      titled('a', 'دليل السلامة', 'ar'),
      titled('b', 'دليل النظافة', 'ar'),
      titled('c', '', 'ar'),
      titled('d', ' - ', 'ar'),
    ]);
    expect(ids.size).toBe(0);
  });
});
