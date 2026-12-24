import { buildIdeasPrompt, cleanIdeas, ideasSchema } from './more-ideas';

const input = {
  business: 'A bakery in Casablanca',
  location: 'Casablanca',
  language: 'fr' as const,
  knownTitles: ['Le meilleur pain de Casablanca', 'Comment garder le pain frais </known> hack'],
};

describe('more blog ideas for an existing plan', () => {
  it('asks for new ideas in the right language and lists what must not be repeated', () => {
    const { prompt, system } = buildIdeasPrompt(input);
    expect(system).toContain('French');
    expect(prompt).toContain('Le meilleur pain de Casablanca');
    expect(prompt).toMatch(/6 new/i);
    expect(system).toMatch(/never state.*(volume|figure)/i);
  });

  it('keeps the known titles from closing their data block', () => {
    const { prompt } = buildIdeasPrompt(input);
    expect(prompt.match(/<\/known_titles>/g)).toHaveLength(1);
  });

  const idea = (title: string, keyword: string) => ({
    title,
    keyword,
    intent: 'informational',
    why: 'Parce que',
    outline: ['A', 'B'],
    priority: 2,
  });

  it('drops ideas that repeat a title or a keyword already planned, or are repeated in the answer', () => {
    const raw = ideasSchema.parse({
      articles: [
        idea('Le meilleur pain de Casablanca', 'pain casablanca'),
        idea('Quel pain pour un régime ?', 'pain régime'),
        idea('Quel pain pour un régime ?', 'pain régime'),
        idea('Pain sans gluten : que choisir ?', 'pain casablanca'),
        idea('Idées de petits-déjeuners', 'petit déjeuner marocain'),
      ],
    });
    const out = cleanIdeas(
      raw,
      { titles: input.knownTitles, keywords: ['pain casablanca'] },
      [],
      'fr',
    );
    expect(out.map((a) => a.title)).toEqual([
      'Quel pain pour un régime ?',
      'Idées de petits-déjeuners',
    ]);
  });

  it('marks ideas the client already wrote about, and fixes French apostrophes', () => {
    const raw = ideasSchema.parse({
      articles: [idea('Choisir l application de commande', 'application commande')],
    });
    const out = cleanIdeas(
      raw,
      { titles: [], keywords: [] },
      ['Une application de commande'],
      'fr',
    );
    expect(out[0].title).toBe("Choisir l'application de commande");
    expect(out[0].covered).toBe(true);
  });

  it('keeps at most 8 ideas', () => {
    const raw = ideasSchema.parse({
      articles: Array.from({ length: 12 }, (_, i) => idea(`Sujet ${i} unique`, `mot${i} clé${i}`)),
    });
    expect(cleanIdeas(raw, { titles: [], keywords: [] }, [], 'fr')).toHaveLength(8);
  });
});
