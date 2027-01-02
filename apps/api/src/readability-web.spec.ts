/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { readabilityOf } = require('../../web/src/lib/readability') as {
  readabilityOf: (content: unknown) => {
    words: number;
    sentences: number;
    avgSentence: number;
    score: number;
    issues: { code: string; n: number }[];
  };
};

const sentence = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + '.';

describe('readability check', () => {
  it('counts words and sentences in every readable field', () => {
    const r = readabilityOf({
      h1: 'Title here',
      introduction: 'One two three. Four five six!',
      sections: [{ heading: 'Part', body: 'Seven eight? Nine ten.' }],
    });
    expect(r.sentences).toBe(4);
    expect(r.words).toBe(10);
  });

  it('skips technical fields that a reader never sees', () => {
    const r = readabilityOf({
      slug: 'a-b-c',
      metaDescription: 'x y z',
      introduction: 'Hello there.',
    });
    expect(r.words).toBe(2);
  });

  it('gives short clear sentences a high score and no issues', () => {
    const para = Array.from({ length: 5 }, () => sentence(10)).join(' ');
    const body = Array.from({ length: 6 }, () => para).join('\n\n');
    const r = readabilityOf({ introduction: body });
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.issues).toEqual([]);
  });

  it('flags long sentences', () => {
    const body = Array.from({ length: 10 }, () => sentence(40)).join(' ');
    const r = readabilityOf({ introduction: body });
    expect(r.issues.map((i) => i.code)).toContain('longSentences');
    expect(r.issues.find((i) => i.code === 'longSentences')?.n).toBe(10);
    expect(r.score).toBeLessThan(70);
  });

  it('flags a paragraph that is a wall of text', () => {
    const wall = Array.from({ length: 20 }, () => sentence(10)).join(' ');
    const r = readabilityOf({ sections: [{ heading: 'A', body: wall }] });
    expect(r.issues.map((i) => i.code)).toContain('longParagraphs');
  });

  it('does not count separate paragraphs as one wall', () => {
    const para = Array.from({ length: 5 }, () => sentence(10)).join(' ');
    const r = readabilityOf({
      sections: [{ heading: 'A', body: [para, para, para, para].join('\n\n') }],
    });
    expect(r.issues.map((i) => i.code)).not.toContain('longParagraphs');
  });

  it('works on Arabic and accented text and never crashes on empty input', () => {
    expect(readabilityOf({ introduction: 'هذا نص قصير. وهذا نص آخر؟' }).sentences).toBe(2);
    expect(readabilityOf({ introduction: 'Été à côté de la mer. Très bien.' }).words).toBe(8);
    expect(readabilityOf({}).score).toBe(0);
    expect(readabilityOf(null).words).toBe(0);
  });
});
