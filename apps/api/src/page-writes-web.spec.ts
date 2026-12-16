/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { pageWrites } = require('../../web/src/lib/page-writes') as {
  pageWrites: (checks: { id: string; ok: boolean }[]) => string[];
};

const checks = (...failed: string[]) =>
  ['title', 'h1', 'intro', 'subheading', 'description', 'length'].map((id) => ({
    id,
    ok: !failed.includes(id),
  }));

describe('what the app can write after a page check', () => {
  it('writes a main heading when it misses the search', () => {
    expect(pageWrites(checks('h1'))).toEqual(['heading']);
  });

  it('writes title and description once when either or both miss it', () => {
    expect(pageWrites(checks('title'))).toEqual(['title']);
    expect(pageWrites(checks('description'))).toEqual(['title']);
    expect(pageWrites(checks('title', 'description', 'h1'))).toEqual(['heading', 'title']);
  });

  it('offers nothing for a good page or for parts it cannot write here', () => {
    expect(pageWrites(checks())).toEqual([]);
    expect(pageWrites(checks('intro', 'subheading', 'length'))).toEqual([]);
  });
});
