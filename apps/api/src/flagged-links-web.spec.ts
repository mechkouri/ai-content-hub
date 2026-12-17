/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { flaggedLinks } = require('../../web/src/lib/flagged-links') as {
  flaggedLinks: (w: { type: string; value: string }[]) => { value: string; href: string }[];
};

describe('the flagged links a person can open and confirm', () => {
  it('takes web addresses only, and gives each one an address a browser can open', () => {
    expect(
      flaggedLinks([
        { type: 'number', value: '500' },
        { type: 'url', value: 'https://site.example/a' },
        { type: 'url', value: 'www.site.example' },
        { type: 'email', value: 'me@site.example' },
      ]),
    ).toEqual([
      { value: 'https://site.example/a', href: 'https://site.example/a' },
      { value: 'www.site.example', href: 'https://www.site.example' },
    ]);
  });

  it('never offers anything that is not a web address', () => {
    expect(flaggedLinks([{ type: 'url', value: 'javascript:alert(1)' }])).toEqual([]);
  });
});
