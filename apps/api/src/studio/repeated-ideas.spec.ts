import { seoChecks } from './content-guard';
import { ArticleContent } from './content-schemas';

const piece = (over: Partial<ArticleContent> = {}): ArticleContent => ({
  seoTitle: 'Marrakech travel guide: plan your trip in the Red City',
  metaDescription:
    'Plan your Marrakech trip: how long to stay, what to see and how to book with local operators in the Red City.',
  slug: 'marrakech-travel-guide',
  h1: 'Marrakech travel guide',
  excerpt: 'A guide.',
  introduction: 'You stand on a terrace at sunset. The call to prayer drifts over the roofs.',
  sections: [
    { heading: 'What you can do here', body: 'The site lists many places to visit and plan.' },
    { heading: 'How long to stay', body: 'Two to four days is enough for the main squares.' },
  ],
  conclusion: 'Take your time and enjoy the city.',
  faq: [{ question: 'Is it free?', answer: 'Yes, searching and planning are free for everyone.' }],
  internalLinkSuggestions: [],
  featuredImageBrief: 'Rooftops',
  imageAltText: 'Rooftops at sunset',
  structuredData: { type: 'Article' },
  ...over,
});
const repeated = (a: ArticleContent) =>
  seoChecks(a, { length: 'short' }).find((c) => c.id === 'repeated-ideas')!;

describe('the same idea said twice', () => {
  it('passes when every sentence says something new', () => {
    const c = repeated(piece());
    expect(c.ok).toBe(true);
    expect(c.params).toEqual({ n: 0 });
  });

  it('flags a sentence that comes back almost word for word', () => {
    const a = piece({
      introduction: 'No business pays to rank higher here, and there is no premium plan.',
      sections: [
        { heading: 'What you can do here', body: 'The site lists many places to visit.' },
        {
          heading: 'Businesses you might find',
          body: 'There is no premium plan, and no business pays to rank higher on the site.',
        },
      ],
    });
    const c = repeated(a);
    expect(c.ok).toBe(false);
    expect(c.params).toEqual({ n: 1 });
  });

  it('lets a FAQ answer restate a fact from the text', () => {
    const a = piece({
      faq: [{ question: 'How long?', answer: 'Two to four days is enough for the main squares.' }],
    });
    expect(repeated(a).ok).toBe(true);
  });

  it('counts each repeat once and ignores short phrases and different ideas', () => {
    const a = piece({
      introduction: 'Book early. Book early.',
      sections: [
        { heading: 'A', body: 'Searching and planning are free for everyone who visits the site.' },
        { heading: 'B', body: 'Prices are shown as ranges and estimates, never as quotes.' },
      ],
    });
    expect(repeated(a).ok).toBe(true);
  });
});
