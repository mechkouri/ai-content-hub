/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const repeatsLib = require('../../web/src/lib/remove-repeats') as {
  removeRepeats: (a: Art) => { article: Art; removed: number };
};

interface Art {
  introduction: string;
  sections: { heading: string; body: string; subsections?: { heading: string; body: string }[] }[];
  conclusion: string;
  faq: { question: string; answer: string }[];
}
const art = (over: Partial<Art> = {}): Art => ({
  introduction:
    'You stand on a terrace at sunset. Always confirm details with the operator before you book.',
  sections: [
    {
      heading: 'One',
      body: 'The site lists many places to visit.\n\nPrices are shown as ranges and estimates, not quotes.',
    },
    {
      heading: 'Two',
      body: 'Confirm details with the operator before you book. Prices are shown as ranges and estimates, not quotes.\n\nTwo to four days is enough.',
    },
  ],
  conclusion: 'Always confirm details with the operator before you book!',
  faq: [{ question: 'Free?', answer: 'Yes, it is free for everyone.' }],
  ...over,
});

describe('removing sentences that repeat an earlier one', () => {
  it('keeps the first time a sentence appears and drops the later ones', () => {
    const { article, removed } = repeatsLib.removeRepeats(art());
    expect(removed).toBe(2);
    expect(article.introduction).toContain('Always confirm details');
    expect(article.sections[0].body).toContain('Prices are shown');
    expect(article.sections[1].body).toBe('Two to four days is enough.');
    // a part that would be left empty keeps its text: every part of an article needs some
    expect(article.conclusion).toBe('Always confirm details with the operator before you book!');
  });

  it('leaves FAQ answers alone', () => {
    const a = art({
      faq: [
        {
          question: 'Booking?',
          answer: 'Always confirm details with the operator before you book.',
        },
      ],
    });
    expect(repeatsLib.removeRepeats(a).article.faq).toEqual(a.faq);
  });

  it('does not touch an article without repeats, and does not change the original', () => {
    const clean = art({
      introduction: 'You stand on a terrace at sunset.',
      sections: [{ heading: 'One', body: 'Two to four days is enough.' }],
      conclusion: 'Take your time.',
    });
    const copy = JSON.stringify(clean);
    const out = repeatsLib.removeRepeats(clean);
    expect(out.removed).toBe(0);
    expect(JSON.stringify(out.article)).toBe(copy);
    const before = JSON.stringify(art());
    const original = art();
    repeatsLib.removeRepeats(original);
    expect(JSON.stringify(original)).toBe(before);
  });

  it('leaves lists, tables, quotes and pictures as they are', () => {
    const list = '- Prices are shown as ranges and estimates, not quotes.\n- Book early.';
    const a = art({
      sections: [
        { heading: 'One', body: 'Prices are shown as ranges and estimates, not quotes.' },
        { heading: 'Two', body: list },
        { heading: 'Three', body: '> Prices are shown as ranges and estimates, not quotes.' },
      ],
    });
    const { article, removed } = repeatsLib.removeRepeats(a);
    expect(removed).toBe(0); // the conclusion repeats the introduction but would be left empty
    expect(article.sections[1].body).toBe(list);
    expect(article.sections[2].body).toContain('> Prices');
  });
});
