import { articleHtml, pastableHtml } from './article-html';

const html = (body: string) => articleHtml({ introduction: body, sections: [], faq: [] });

describe('lists in article text', () => {
  it('turns lines starting with "- " into a bullet list, keeping the sentence before it', () => {
    expect(html('Three things to check:\n- the **fridge**\n- the freezer\n- the display')).toBe(
      '<p>Three things to check:</p>\n<ul><li>the <strong>fridge</strong></li><li>the freezer</li><li>the display</li></ul>',
    );
  });

  it('turns numbered lines into a numbered list', () => {
    expect(html('1. Wash\n2. Rinse\n3) Dry')).toBe(
      '<ol><li>Wash</li><li>Rinse</li><li>Dry</li></ol>',
    );
  });

  it('handles a list followed by more text in the same block', () => {
    expect(html('- a\n- b\nThen carry on.')).toBe(
      '<ul><li>a</li><li>b</li></ul>\n<p>Then carry on.</p>',
    );
  });

  it('leaves dashes and numbers inside sentences alone', () => {
    expect(html('A well-known - and old - rule.\n-5 degrees is too cold.\n2026 is the year.')).toBe(
      '<p>A well-known - and old - rule.<br>-5 degrees is too cold.<br>2026 is the year.</p>',
    );
  });

  it('escapes everything inside a list', () => {
    expect(html('- <script>alert(1)</script>')).toBe(
      '<ul><li>&lt;script&gt;alert(1)&lt;/script&gt;</li></ul>',
    );
  });

  it('keeps links in a list and right-to-left for Arabic', () => {
    expect(html('- see [guide](https://example.com/g)')).toContain(
      '<li>see <a href="https://example.com/g" rel="noopener">guide</a></li>',
    );
    const ar = articleHtml({ introduction: '- بند', sections: [], faq: [] }, 'ar');
    expect(ar).toBe('<div dir="rtl" lang="ar">\n<ul><li>بند</li></ul>\n</div>');
  });

  it('works the same in the text made for pasting', () => {
    expect(pastableHtml({ introduction: '- a\n- b', sections: [], faq: [] }).html).toBe(
      '<ul><li>a</li><li>b</li></ul>',
    );
  });
});
