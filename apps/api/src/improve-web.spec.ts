export {};

const lib = require('../../web/src/lib/improve') as {
  improveAll: <A>(
    article: A,
    call: (step: string, article: A) => Promise<{ content: A; added: number }>,
  ) => Promise<{ article: A; changed: boolean; results: any[] }>;
};

describe('improving an article in one click', () => {
  it('runs clearer text, links, table then boxes, each on the result of the one before', async () => {
    const out = await lib.improveAll(['start'], async (step, a) => ({
      content: [...a, step],
      added: 1,
    }));
    expect(out.article).toEqual(['start', 'clearer', 'sitelinks', 'table', 'boxes']);
    expect(out.changed).toBe(true);
    expect(out.results.map((r) => r.step)).toEqual(['clearer', 'sitelinks', 'table', 'boxes']);
  });

  it('keeps going when one step fails, and ignores a step that added nothing', async () => {
    const failure = new Error('no website');
    const out = await lib.improveAll(['start'], async (step, a) => {
      if (step === 'sitelinks') throw failure;
      return { content: [...a, step], added: step === 'boxes' ? 2 : 0 };
    });
    expect(out.article).toEqual(['start', 'boxes']);
    expect(out.results).toEqual([
      { step: 'clearer', added: 0 },
      { step: 'sitelinks', added: 0, error: failure },
      { step: 'table', added: 0 },
      { step: 'boxes', added: 2 },
    ]);
  });

  it('says nothing changed when every step added nothing', async () => {
    const out = await lib.improveAll(['start'], async (_s, a) => ({ content: a, added: 0 }));
    expect(out.changed).toBe(false);
  });
});
