import { seoChecks } from './content-guard';
import { ArticleContent } from './content-schemas';

const base = (over: Partial<ArticleContent> = {}): ArticleContent => ({
  seoTitle: 'Marrakech travel guide: plan your trip in the Red City',
  metaDescription:
    'Plan your Marrakech trip: how long to stay, what to see and how to book with local operators in the Red City.',
  slug: 'marrakech-travel-guide',
  h1: 'Marrakech travel guide',
  excerpt: 'A guide.',
  introduction: 'You stand on a terrace at sunset. The call to prayer drifts over the roofs.',
  sections: [
    { heading: 'How long to stay', body: 'Two to four days is enough for the main squares.' },
    { heading: 'What to see', body: 'The gardens are calm. The souks are loud.' },
  ],
  conclusion: 'Take your time and enjoy the city.',
  faq: [{ question: 'Is it free?', answer: 'Yes, it is free.' }],
  internalLinkSuggestions: [],
  featuredImageBrief: 'Rooftops',
  imageAltText: 'Rooftops at sunset',
  structuredData: { type: 'Article' },
  ...over,
});
const run = (a: ArticleContent, kw?: string) =>
  Object.fromEntries(
    seoChecks(a, { primaryKeyword: kw, length: 'short' }).map((c) => [c.id, c] as const),
  );

describe('keyword at the start of the SEO title', () => {
  it('passes when the keyword comes in the first half of the title', () => {
    expect(run(base(), 'Marrakech travel guide')['keyword-start'].ok).toBe(true);
  });
  it('fails when the keyword comes late, and is absent without a keyword', () => {
    const late = base({ seoTitle: 'Plan your trip in the Red City with this Marrakech guide' });
    expect(run(late, 'Marrakech guide')['keyword-start'].ok).toBe(false);
    expect(run(base())['keyword-start']).toBeUndefined();
  });
});

describe('transition words', () => {
  const linked = base({
    introduction: 'You stand on a terrace. However, you do not know where to start.',
    sections: [
      {
        heading: 'A',
        body: 'First, pick a district. Then book a riad. Because it is quiet, sleep well.',
      },
    ],
    conclusion: 'Finally, take your time.',
  });
  it('passes when enough sentences use words that link ideas', () => {
    expect(run(linked)['transition-words'].ok).toBe(true);
  });
  it('fails when almost none do', () => {
    expect(run(base())['transition-words'].ok).toBe(false);
  });
  it('understands French and is skipped for Arabic text', () => {
    const fr = base({
      introduction: 'Vous voulez voir la ville. Pourtant, vous ne savez pas par où commencer.',
      sections: [
        { heading: 'A', body: "D'abord, choisissez un quartier. Ensuite, réservez un riad." },
      ],
      conclusion: 'Enfin, prenez votre temps.',
    });
    expect(run(fr)['transition-words'].ok).toBe(true);
    const ar = base({
      introduction: 'تقف على شرفة عند الغروب وتسمع الأذان فوق الأسطح.',
      sections: [{ heading: 'أ', body: 'اختر حيا هادئا لتقيم فيه عدة ايام جميلة.' }],
      conclusion: 'خذ وقتك واستمتع بالمدينة العتيقة الجميلة.',
    });
    expect(run(ar)['transition-words']).toBeUndefined();
  });
});

describe('keyword in a picture description', () => {
  const withPicture = (alt: string) =>
    base({
      introduction: `You stand on a terrace.\n\n![${alt}](media:77777777-7777-4777-8777-777777777777 "Photo: A")`,
    });
  it('passes when a picture description holds the keyword', () => {
    expect(
      run(withPicture('Marrakech travel guide rooftops'), 'marrakech travel guide')[
        'keyword-image-alt'
      ].ok,
    ).toBe(true);
  });
  it('fails when pictures exist but none mention it, and is absent without pictures', () => {
    expect(
      run(withPicture('Rooftops at sunset'), 'marrakech travel guide')['keyword-image-alt'].ok,
    ).toBe(false);
    expect(run(base(), 'marrakech travel guide')['keyword-image-alt']).toBeUndefined();
  });
});

describe('a short introduction', () => {
  it('passes up to 120 words and fails beyond', () => {
    const long = base({ introduction: Array.from({ length: 130 }, () => 'word').join(' ') + '.' });
    expect(run(base())['intro-length'].ok).toBe(true);
    expect(run(long)['intro-length'].ok).toBe(false);
    expect(run(long)['intro-length'].params).toEqual({ n: 130, max: 120 });
  });
});
