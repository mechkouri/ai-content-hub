/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { allChanges } = require('../../web/src/lib/all-changes') as {
  allChanges: (
    page: string,
    written: Record<string, any>,
    labels: Record<string, string>,
  ) => string;
};

const labels = { page: 'Page', heading: 'H1', title: 'Title', faq: 'FAQ', links: 'Links' };
const url = 'https://a.example/x';

describe('every change for one page, as text to send', () => {
  it('is empty when nothing was written yet', () => {
    expect(allChanges(url, {}, labels)).toBe('');
    expect(
      allChanges(
        url,
        { heading: { headingTag: null }, faq: { block: null }, links: { suggestions: [] } },
        labels,
      ),
    ).toBe('');
  });

  it('numbers only what exists and keeps the code as it is', () => {
    const text = allChanges(
      url,
      {
        heading: { headingTag: '<h1>Bread</h1>' },
        links: { suggestions: [{ url: 'https://a.example/y', sentence: 'We bake bread.' }] },
      },
      labels,
    );
    expect(text).toBe(
      [
        'Page: https://a.example/x',
        '1. H1\n<h1>Bread</h1>',
        '2. Links\nhttps://a.example/x\n\nhttps://a.example/y\n"We bake bread."',
      ].join('\n\n'),
    );
  });

  it('includes title and questions', () => {
    const text = allChanges(
      url,
      { title: { tags: '<title>T</title>' }, faq: { block: '<section>Q</section>' } },
      labels,
    );
    expect(text).toContain('1. Title\n<title>T</title>');
    expect(text).toContain('2. FAQ\n<section>Q</section>');
  });
});
