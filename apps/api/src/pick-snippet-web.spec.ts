/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { pickSnippet } = require('../../web/src/lib/pick-snippet') as {
  pickSnippet: (result: any, field: 'title' | 'description' | 'heading', index: number) => any;
};
const { snippetTags, headingTag } = require('./strategy/snippet') as {
  snippetTags: (t: string, d: string) => string;
  headingTag: (h: string) => string;
};

const result = {
  titles: ['A', 'B "b" <&>'],
  descriptions: ['one', 'two'],
  headings: ['H', 'H2 & co'],
  tags: snippetTags('A', 'one'),
  headingTag: headingTag('H'),
};

describe('choosing which suggestion to use', () => {
  it('rebuilds the lines exactly as the server writes them', () => {
    const next = pickSnippet(result, 'title', 1);
    expect(next.picked).toEqual({ title: 1, description: 0 });
    expect(next.tags).toBe(snippetTags('B "b" <&>', 'one'));
    expect(pickSnippet(next, 'description', 1).tags).toBe(snippetTags('B "b" <&>', 'two'));
    expect(pickSnippet(result, 'heading', 1).headingTag).toBe(headingTag('H2 & co'));
  });

  it('keeps the suggestions and ignores one that does not exist', () => {
    expect(pickSnippet(result, 'title', 1).titles).toEqual(result.titles);
    expect(pickSnippet(result, 'title', 9).tags).toBe(result.tags);
  });
});
