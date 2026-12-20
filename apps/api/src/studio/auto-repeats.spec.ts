import { removeRepeats } from './remove-repeats';

const piece = () => ({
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
  conclusion: 'Take your time.',
  faq: [
    { question: 'Booking?', answer: 'Always confirm details with the operator before you book.' },
  ],
});

describe('removing repeated sentences when an article is written', () => {
  it('keeps the first time each sentence is said and counts what it cut', () => {
    const { article, removed } = removeRepeats(piece());
    expect(removed).toBe(2);
    expect(article.sections[1].body).toBe('Two to four days is enough.');
    expect(article.introduction).toContain('Always confirm details');
  });

  it('leaves the FAQ and the other fields of the article alone', () => {
    const p = { ...piece(), seoTitle: 'Title', slug: 'a-b' };
    const { article } = removeRepeats(p);
    expect(article.faq).toEqual(p.faq);
    expect(article.seoTitle).toBe('Title');
    expect(article.slug).toBe('a-b');
  });

  it('never empties a part of the article', () => {
    const p = {
      ...piece(),
      conclusion: 'Always confirm details with the operator before you book!',
    };
    expect(removeRepeats(p).article.conclusion).toBe(p.conclusion);
  });
});
