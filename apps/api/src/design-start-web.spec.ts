export {};

interface Words {
  headline: string;
  subline: string;
  cta: string;
}
type Texts = Words & { eyebrow: string };
interface Item {
  id: string;
  type: string;
  text?: string;
  size?: number;
  box?: string | null;
  uppercase?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/design/start') as {
  templateTexts: (sample: Texts, words: Words | null) => Texts;
  wordsFor: (elements: Item[], words: Words) => Map<string, string>;
};

const sample: Texts = {
  eyebrow: 'Open day',
  headline: 'Visit our campus',
  subline: 'Saturday 10:00',
  cta: 'Register',
};

describe('the words shown in a style', () => {
  it('shows the sample words when no post is chosen', () => {
    expect(lib.templateTexts(sample, null)).toEqual(sample);
  });

  it('shows only the words of the chosen post, never invented sample details', () => {
    expect(
      lib.templateTexts(sample, { headline: 'New shoes in store', subline: '', cta: '' }),
    ).toEqual({ eyebrow: '', headline: 'New shoes in store', subline: '', cta: '' });
  });

  it('keeps a sample title if the post has none', () => {
    expect(lib.templateTexts(sample, { headline: '', subline: 'x', cta: 'Buy' })).toEqual({
      eyebrow: '',
      headline: 'Visit our campus',
      subline: 'x',
      cta: 'Buy',
    });
  });
});

describe('putting a post into an existing design', () => {
  const elements: Item[] = [
    { id: 'label', type: 'text', size: 28, box: 'accent', uppercase: true },
    { id: 'title', type: 'text', size: 90, box: null },
    { id: 'second', type: 'text', size: 40, box: null },
    { id: 'button', type: 'text', size: 34, box: 'accent', uppercase: false },
    { id: 'shape', type: 'shape' },
  ];

  it('fills the title, second line and button', () => {
    const out = lib.wordsFor(elements, { headline: 'H', subline: 'S', cta: 'C' });
    expect(Object.fromEntries(out)).toEqual({ title: 'H', second: 'S', button: 'C' });
  });

  it('leaves text alone when the post has nothing for it, and copes with no text', () => {
    expect([...lib.wordsFor(elements, { headline: 'H', subline: '', cta: '' }).keys()]).toEqual([
      'title',
    ]);
    expect(lib.wordsFor([], { headline: 'H', subline: '', cta: '' }).size).toBe(0);
  });
});
