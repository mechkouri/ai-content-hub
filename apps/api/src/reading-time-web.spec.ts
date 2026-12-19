/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { readingMinutes } = require('../../web/src/lib/reading-time') as {
  readingMinutes: (words: number) => number;
};

describe('reading time', () => {
  it('counts about 200 words a minute, rounded up, and at least one minute', () => {
    expect(readingMinutes(0)).toBe(1);
    expect(readingMinutes(150)).toBe(1);
    expect(readingMinutes(200)).toBe(1);
    expect(readingMinutes(201)).toBe(2);
    expect(readingMinutes(889)).toBe(5);
  });
  it('copes with bad numbers', () => {
    expect(readingMinutes(Number.NaN)).toBe(1);
    expect(readingMinutes(-40)).toBe(1);
  });
});
