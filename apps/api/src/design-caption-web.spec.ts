/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { captionFromDoc } = require('../../web/src/lib/design/caption') as {
  captionFromDoc: (d: { elements: unknown[] }) => string;
};

const text = (t: string, y: number, x = 0) => ({ type: 'text', text: t, x, y });

describe('caption from a design', () => {
  it('reads the texts from top to bottom', () => {
    expect(captionFromDoc({ elements: [text('Second', 200), text('First', 10)] })).toBe(
      'First\n\nSecond',
    );
  });
  it('skips shapes, empty texts and repeats', () => {
    const doc = {
      elements: [
        { type: 'shape', x: 0, y: 0 },
        text('  ', 5),
        text('Hello', 10),
        text('hello', 20),
      ],
    };
    expect(captionFromDoc(doc)).toBe('Hello');
  });
  it('is empty for a design without words', () => {
    expect(captionFromDoc({ elements: [] })).toBe('');
  });
});
