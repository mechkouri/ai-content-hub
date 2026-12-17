/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { removeFlagged } = require('../../web/src/lib/remove-flagged') as {
  removeFlagged: <T>(content: T, values: string[]) => { content: T; removed: number };
};

describe('removing the sentences that hold unconfirmed details', () => {
  it('drops only the sentence with the flagged number', () => {
    const out = removeFlagged({ body: 'We are open. Over 500 clients trust us. Call us.' }, [
      '500',
    ]);
    expect(out).toEqual({ content: { body: 'We are open. Call us.' }, removed: 1 });
  });

  it('does not mistake a longer number for the flagged one', () => {
    const body = 'Founded in 2005. About 1,500 visits. Rated 50.5 overall.';
    expect(removeFlagged({ body }, ['50', '500', '00'])).toEqual({ content: { body }, removed: 0 });
  });

  it('matches Arabic digits, links and emails whatever the capitals', () => {
    const out = removeFlagged(
      {
        a: 'مرحبا بكم. لدينا ٥٠٠ عميل؟ تواصلوا معنا.',
        b: ['Read this. See HTTPS://Site.example/x now.', 'Write to Me@site.example today. Bye.'],
      },
      ['500', 'https://site.example/x', 'me@site.example'],
    );
    expect(out.content).toEqual({
      a: 'مرحبا بكم. تواصلوا معنا.',
      b: ['Read this.', 'Bye.'],
    });
    expect(out.removed).toBe(3);
  });

  it('keeps lists and paragraphs in shape', () => {
    const body = 'Intro line.\n\n1. Wash hands.\n2. Keep at 63 degrees.\n3. Clean daily.';
    expect(removeFlagged({ body }, ['63']).content.body).toBe(
      'Intro line.\n\n1. Wash hands.\n3. Clean daily.',
    );
  });

  it('never empties a field, and leaves tables, pictures and the address alone', () => {
    const content = {
      h1: 'The 2030 guide',
      slug: 'guide-2030',
      body: '| Year | 2030 |\n![x](media:2030)',
    };
    expect(removeFlagged(content, ['2030'])).toEqual({ content, removed: 0 });
  });
});
