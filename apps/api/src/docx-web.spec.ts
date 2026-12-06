import { load } from 'cheerio';

const lib = require('../../web/src/lib/docx') as {
  articleToDocx: (a: any) => Uint8Array;
  docxName: (title: string) => string;
};

/** Reads a stored zip the way an unzip tool does: through the list at the end of the file. */
function unzip(zip: Uint8Array): Record<string, string> {
  const b = Buffer.from(zip);
  const end = b.length - 22;
  expect(b.readUInt32LE(end)).toBe(0x06054b50);
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const size = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28);
    const extra = b.readUInt16LE(at + 30);
    const comment = b.readUInt16LE(at + 32);
    const local = b.readUInt32LE(at + 42);
    const name = b.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    out[name] = b.subarray(start, start + size).toString('utf8');
    at += 46 + nameLength + extra + comment;
  }
  return out;
}

const article = (over: Record<string, unknown> = {}) => ({
  seoTitle: 't',
  metaDescription: 'd',
  slug: 's',
  h1: 'Learn to bake',
  excerpt: 'x',
  introduction: 'Baking is **fun** and *simple*.',
  sections: [
    {
      heading: 'Flour & water',
      body: 'First paragraph.\n\nSecond with a [guide](https://example.com/guide?a=1&b=2) inside.',
      subsections: [{ heading: 'Yeast', body: 'Use 1 < 2 grams.' }],
    },
  ],
  conclusion: 'Enjoy.',
  faq: [{ question: 'How long?', answer: 'About an hour.' }],
  internalLinkSuggestions: [],
  featuredImageBrief: '',
  imageAltText: '',
  structuredData: { type: 'Article' },
  ...over,
});

const doc = (a = article()) => {
  const files = unzip(lib.articleToDocx(a));
  return { files, $: load(files['word/document.xml'], { xmlMode: true }) };
};
const styleOf = ($: ReturnType<typeof load>) =>
  $('w\\:p')
    .map((_, p) => $(p).find('w\\:pStyle').attr('w:val') ?? 'Normal')
    .get();

describe('article as a Word file', () => {
  it('has the parts Word needs, all well-formed', () => {
    const { files } = doc();
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'word/_rels/document.xml.rels',
      'word/document.xml',
      'word/styles.xml',
    ]);
    for (const xml of Object.values(files)) {
      const $ = load(xml, { xmlMode: true });
      expect($.root().children().length).toBe(1);
    }
    expect(files['[Content_Types].xml']).toContain('wordprocessingml.document.main+xml');
  });

  it('uses real headings in reading order', () => {
    const { $ } = doc();
    expect(styleOf($)).toEqual([
      'Title',
      'Normal', // introduction
      'Heading2',
      'Normal',
      'Normal',
      'Heading3',
      'Normal',
      'Normal', // conclusion
      'Heading2', // FAQ
      'Heading3',
      'Normal',
    ]);
    expect($('w\\:p').first().text()).toBe('Learn to bake');
  });

  it('keeps bold and italic, and escapes special characters', () => {
    const { $, files } = doc();
    const runs = $('w\\:p').eq(1).find('w\\:r');
    expect(runs.map((_, r) => $(r).text()).get()).toEqual([
      'Baking is ',
      'fun',
      ' and ',
      'simple',
      '.',
    ]);
    expect($(runs[1]).find('w\\:b').length).toBe(1);
    expect($(runs[3]).find('w\\:i').length).toBe(1);
    expect($(runs[0]).find('w\\:b').length).toBe(0);
    expect($('w\\:p').eq(2).text()).toBe('Flour & water');
    expect($('w\\:p').eq(6).text()).toBe('Use 1 < 2 grams.');
    expect(files['word/document.xml']).toContain('Flour &amp; water');
  });

  it('turns web links into real links and drops other kinds', () => {
    const { $, files } = doc();
    const link = $('w\\:hyperlink');
    expect(link.length).toBe(1);
    expect(link.text()).toBe('guide');
    const rels = load(files['word/_rels/document.xml.rels'], { xmlMode: true });
    const target = rels(`Relationship[Id="${link.attr('r:id')}"]`);
    expect(target.attr('Target')).toBe('https://example.com/guide?a=1&b=2');
    expect(target.attr('TargetMode')).toBe('External');

    const odd = doc(article({ introduction: 'See [bad](javascript:alert(1)) now.', sections: [] }));
    expect(odd.$('w\\:hyperlink').length).toBe(0);
    expect(odd.files['word/_rels/document.xml.rels']).not.toContain('javascript:');
  });

  it('leaves out pictures that only exist inside the app', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const { $ } = doc(
      article({ introduction: `Before.\n\n![A cake](media:${id} "Credit")\n\nAfter.` }),
    );
    expect(
      $('w\\:p')
        .map((_, p) => $(p).text())
        .get()
        .slice(1, 3),
    ).toEqual(['Before.', 'After.']);
  });

  it('writes lists as indented lines with a bullet or a number', () => {
    const { $ } = doc(
      article({
        introduction: 'Check:\n- the **fridge**\n- the freezer\n\n1. Wash\n2. Dry',
        sections: [],
      }),
    );
    const lines = $('w\\:p')
      .map((_, p) => $(p).text())
      .get();
    expect(lines.slice(1, 7)).toEqual([
      'Check:',
      '• the fridge',
      '• the freezer',
      '1. Wash',
      '2. Dry',
      'Enjoy.',
    ]);
    expect($('w\\:p').eq(2).find('w\\:ind').length).toBe(1);
    expect($('w\\:p').eq(1).find('w\\:ind').length).toBe(0);
  });

  it('writes a table as a real Word table and an answer box as an indented paragraph', () => {
    const { $, files } = doc(
      article({
        introduction:
          'Before.\n\n| Point | Expectation |\n| --- | --- |\n| **Fridge** | 4 °C or less |\n| Plan | Dated |\n\n> A quotable\n> answer.',
        sections: [],
      }),
    );
    expect($('w\\:tbl').length).toBe(1);
    expect($('w\\:tr').length).toBe(3);
    expect($('w\\:tr').first().text()).toBe('PointExpectation');
    expect($('w\\:tr').eq(1).text()).toBe('Fridge4 °C or less');
    expect($('w\\:tr').first().find('w\\:b').length).toBeGreaterThan(0); // the header row is bold
    const quote = $('w\\:p').filter((_, p) => $(p).text() === 'A quotableanswer.');
    expect(quote.length).toBe(1); // the two lines are one paragraph, with a break between
    expect(quote.find('w\\:br').length).toBe(1);
    expect(quote.find('w\\:ind').length).toBe(1);
    expect(files['word/document.xml']).not.toContain('&gt; ');
    expect(files['word/document.xml']).not.toContain('| ---');
  });

  it('reads right to left for Arabic', () => {
    const ar = doc(
      article({ h1: 'تعلم الخبز', introduction: 'الخبز سهل.', sections: [], faq: [] }),
    );
    expect(ar.$('w\\:bidi').length).toBeGreaterThan(0);
    expect(ar.$('w\\:rtl').length).toBeGreaterThan(0);
    expect(doc().$('w\\:bidi').length).toBe(0);
  });

  it('names the file from the title', () => {
    expect(lib.docxName('Learn to bake: 5 tips!')).toBe('Learn-to-bake-5-tips.docx');
    expect(lib.docxName('')).toBe('article.docx');
    expect(lib.docxName('تعلم الخبز')).toBe('تعلم-الخبز.docx');
  });
});
