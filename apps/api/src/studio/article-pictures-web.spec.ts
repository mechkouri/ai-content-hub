// Pure helpers of the web app (no React): which pictures an article needs, where they go, and how the final
// article is read for display. They write and read the same picture syntax as the API, so both are tested here.
import { imageAssetIds } from '../common/inline';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../../web/src/lib/article-pictures') as {
  pictureIdeas: (a: any) => { prompt: string; alt: string; section: number | null }[];
  placePictures: (
    a: any,
    placed: { assetId: string; alt: string; section: number | null }[],
  ) => any;
  hasPictures: (a: any) => boolean;
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const view = require('../../../web/src/lib/article-view') as {
  viewBlocks: (text: string) => any[];
  inlineTokens: (text: string) => any[];
  tableOfContents: (a: any) => { id: string; title: string }[];
  headingId: (index: number) => string;
};

const ID1 = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const ID2 = '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const ID3 = '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const article = (sections: number, over: Record<string, unknown> = {}) => ({
  h1: 'Learn to bake',
  featuredImageBrief: 'A warm bakery counter at sunrise',
  imageAltText: 'Fresh bread on a counter',
  introduction: 'Intro text.',
  sections: Array.from({ length: sections }, (_, i) => ({
    heading: `Step ${i + 1}`,
    body: `Body ${i + 1}.`,
  })),
  conclusion: 'Done.',
  faq: [],
  ...over,
});

describe('pictures for an article', () => {
  it('asks for three pictures when there are four or more sections, two for fewer, one for none', () => {
    expect(lib.pictureIdeas(article(6))).toHaveLength(3);
    expect(lib.pictureIdeas(article(4))).toHaveLength(3);
    expect(lib.pictureIdeas(article(3))).toHaveLength(2);
    expect(lib.pictureIdeas(article(1))).toHaveLength(2);
    expect(lib.pictureIdeas(article(0))).toHaveLength(1);
  });

  it('draws the first from the writer’s image idea and spreads the others over different sections', () => {
    const ideas = lib.pictureIdeas(article(6));
    expect(ideas[0]).toMatchObject({ alt: 'Fresh bread on a counter', section: null });
    expect(ideas[0].prompt).toContain('A warm bakery counter at sunrise');
    expect(ideas[0].prompt).toContain('no text'); // pictures must not carry lettering
    const sections = ideas.slice(1).map((i) => i.section);
    expect(new Set(sections).size).toBe(2);
    for (const s of sections) expect(s).toBeGreaterThanOrEqual(0);
    for (const s of sections) expect(s).toBeLessThan(6);
    expect(sections[0]).toBeLessThan(sections[1] as number);
    expect(ideas[1].alt).toBe(`Step ${(sections[0] as number) + 1} – Learn to bake`);
    expect(ideas[1].prompt).toContain(`Step ${(sections[0] as number) + 1}`);
    expect(ideas[1].prompt).toContain('Learn to bake');
    for (const i of ideas) expect(i.prompt.length).toBeLessThanOrEqual(500);
  });

  it('falls back to the title when the writer gave no image idea', () => {
    const [first] = lib.pictureIdeas(article(2, { featuredImageBrief: ' ', imageAltText: '' }));
    expect(first.prompt).toContain('Learn to bake');
    expect(first.alt).toBe('Learn to bake');
  });

  it('puts each picture in the text as a paragraph of its own, without changing the rest', () => {
    const a = article(6);
    const ideas = lib.pictureIdeas(a);
    const placed = ideas.map((i, n) => ({
      assetId: [ID1, ID2, ID3][n],
      alt: i.alt,
      section: i.section,
    }));
    const out = lib.placePictures(a, placed);
    expect(a.introduction).toBe('Intro text.'); // the original is left alone
    expect(out.introduction).toBe(`Intro text.\n\n![Fresh bread on a counter](media:${ID1})`);
    const ids = [out.introduction, ...out.sections.map((s: any) => s.body)].flatMap(imageAssetIds);
    expect(ids).toEqual([ID1, ID2, ID3]);
    const withPicture = out.sections.filter((s: any) => s.body.includes('media:'));
    expect(withPicture).toHaveLength(2);
    expect(out.sections.map((s: any) => s.heading)).toEqual(a.sections.map((s: any) => s.heading));
    expect(out.conclusion).toBe('Done.');
  });

  it('does not add a picture twice and knows when an article already has pictures', () => {
    const a = article(2);
    expect(lib.hasPictures(a)).toBe(false);
    const once = lib.placePictures(a, [{ assetId: ID1, alt: 'x', section: null }]);
    expect(lib.hasPictures(once)).toBe(true);
    const twice = lib.placePictures(once, [{ assetId: ID1, alt: 'x', section: null }]);
    expect(twice.introduction).toBe(once.introduction);
    expect(
      lib.hasPictures({ ...a, sections: [{ heading: 'h', body: `![a](media:${ID2})` }] }),
    ).toBe(true);
  });

  it('removes characters that would break the picture syntax from the description', () => {
    const out = lib.placePictures(article(1), [
      { assetId: ID1, alt: 'A [odd] "title"\nhere', section: null },
    ]);
    expect(imageAssetIds(out.introduction)).toEqual([ID1]);
  });
});

describe('reading the final article for display', () => {
  it('splits text into paragraphs, lists and pictures in order', () => {
    const blocks = view.viewBlocks(
      `First line\nsecond line\n\n- one\n- two\n\n1. a\n2. b\n\n![A cake](media:${ID1} "Credit")\n\nLast.`,
    );
    expect(blocks).toEqual([
      { type: 'p', text: 'First line\nsecond line' },
      { type: 'ul', items: ['one', 'two'] },
      { type: 'ol', items: ['a', 'b'] },
      { type: 'img', assetId: ID1, alt: 'A cake', caption: 'Credit' },
      { type: 'p', text: 'Last.' },
    ]);
    expect(view.viewBlocks('')).toEqual([]);
  });

  it('turns bold, italic and web links into parts, and never makes other links', () => {
    expect(
      view.inlineTokens('Baking is **fun** and *simple*, see [guide](https://e.com/a?b=1).'),
    ).toEqual([
      { type: 'text', text: 'Baking is ' },
      { type: 'b', text: 'fun' },
      { type: 'text', text: ' and ' },
      { type: 'i', text: 'simple' },
      { type: 'text', text: ', see ' },
      { type: 'a', text: 'guide', href: 'https://e.com/a?b=1' },
      { type: 'text', text: '.' },
    ]);
    const odd = view.inlineTokens('Click [bad](javascript:alert(1)) now');
    expect(odd.some((t: any) => t.type === 'a')).toBe(false);
    expect(view.inlineTokens('plain')).toEqual([{ type: 'text', text: 'plain' }]);
  });

  it('reads tables and answer boxes', () => {
    const blocks = view.viewBlocks(
      'Intro line.\n\n| Point | Expectation |\n| --- | --- |\n| Fridge | 4 °C or less |\n| Plan | Written and dated |\n\n> Short, quotable answer.\n> Second line.',
    );
    expect(blocks).toEqual([
      { type: 'p', text: 'Intro line.' },
      {
        type: 'table',
        head: ['Point', 'Expectation'],
        rows: [
          ['Fridge', '4 °C or less'],
          ['Plan', 'Written and dated'],
        ],
      },
      { type: 'quote', text: 'Short, quotable answer.\nSecond line.' },
    ]);
  });

  it('does not take a lone line with a bar for a table', () => {
    expect(view.viewBlocks('A | B is not a table')).toEqual([
      { type: 'p', text: 'A | B is not a table' },
    ]);
  });

  it('lists the sections for a table of contents, with stable anchors', () => {
    const toc = view.tableOfContents({
      sections: [{ heading: 'First?' }, { heading: 'Second' }],
      faq: [{ question: 'Q' }],
    });
    expect(toc).toEqual([
      { id: view.headingId(0), title: 'First?' },
      { id: view.headingId(1), title: 'Second' },
      { id: 'faq', title: 'FAQ' },
    ]);
    expect(view.tableOfContents({ sections: [], faq: [] })).toEqual([]);
  });

  it('describes a section picture with its heading and the article title, within 125 characters', () => {
    const long = 'x'.repeat(130);
    const ideas = lib.pictureIdeas({
      h1: long,
      sections: [{ heading: 'Morning rush', body: 'b' }],
    });
    expect(ideas[1].alt).toBe('Morning rush');
    const ok = lib.pictureIdeas({
      h1: 'Marrakech guide',
      sections: [{ heading: 'Morning rush', body: 'b' }],
    });
    expect(ok[1].alt).toBe('Morning rush – Marrakech guide');
  });
});
