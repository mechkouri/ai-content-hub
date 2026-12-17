/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { bestAction } = require('../../web/src/lib/search-data') as {
  bestAction: (row: { need: 'title' | 'up'; position: number }) => 'page' | 'article';
};

describe('what to do first for a search', () => {
  it('improves the page that is already on the first page of results', () => {
    expect(bestAction({ need: 'up', position: 4 })).toBe('page');
    expect(bestAction({ need: 'up', position: 10.4 })).toBe('page');
  });

  it('writes an article when nothing of yours is on the first page', () => {
    expect(bestAction({ need: 'up', position: 11 })).toBe('article');
  });

  it('fixes the page when people see it and do not click', () => {
    expect(bestAction({ need: 'title', position: 18 })).toBe('page');
  });
});
