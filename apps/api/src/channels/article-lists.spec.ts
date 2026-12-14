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

describe('tables, answer boxes, table of contents and schema in article HTML', () => {
  it('turns a table into a real table with a header', () => {
    expect(html('| A | B |\n| --- | --- |\n| **x** | y < z |')).toBe(
      '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><strong>x</strong></td><td>y &lt; z</td></tr></tbody></table>',
    );
  });

  it('turns lines starting with "> " into an answer box', () => {
    expect(html('Text.\n\n> A quotable\n> answer.')).toBe(
      '<p>Text.</p>\n<blockquote><p>A quotable<br>answer.</p></blockquote>',
    );
  });

  it('adds anchors to section headings and a table of contents when asked', () => {
    const a = {
      introduction: 'Hi.',
      sections: [
        { heading: 'First?', body: 'x' },
        { heading: 'Second', body: 'y' },
      ],
      faq: [{ question: 'Why?', answer: 'Because.' }],
    };
    const plain = articleHtml(a);
    expect(plain).toContain('<h2>First?</h2>'); // other uses of the HTML are unchanged
    expect(plain).not.toContain('<nav');
    expect(articleHtml(a, 'en', undefined, { anchors: true })).toContain(
      '<h2 id="section-1">First?</h2>',
    );
    const withToc = articleHtml(a, 'fr', undefined, { toc: true });
    expect(withToc).toContain('<nav aria-label="Sommaire"><h2>Sommaire</h2><ol>');
    expect(withToc).toContain('<li><a href="#section-2">Second</a></li>');
    expect(withToc).toContain('<li><a href="#faq">FAQ</a></li>');
    expect(withToc).toContain('<h2 id="faq">FAQ</h2>');
  });

  it('adds FAQ schema for search and AI assistants when asked, escaped and without markup marks', () => {
    const a = {
      introduction: '',
      sections: [],
      faq: [{ question: 'Is <b> ok?', answer: 'Yes, **really**. See [x](https://e.com/a).' }],
    };
    expect(articleHtml(a)).not.toContain('ld+json');
    const out = articleHtml(a, 'en', undefined, { schema: true });
    const json = out.match(/<script type="application\/ld\+json">(.*)<\/script>/s)![1];
    expect(json).not.toContain('</');
    const data = JSON.parse(json);
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity[0].name).toBe('Is <b> ok?');
    expect(data.mainEntity[0].acceptedAnswer.text).toBe('Yes, really. See x.');
  });

  it('is used by the text made for pasting', () => {
    const r = pastableHtml({
      introduction: 'Hi.',
      sections: [
        { heading: 'One', body: 'x' },
        { heading: 'Two', body: 'y' },
      ],
      faq: [{ question: 'Why?', answer: 'Because.' }],
    });
    expect(r.html).toContain('<nav');
    expect(r.html).toContain('FAQPage');
  });
});
