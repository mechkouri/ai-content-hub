/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { cutForSearch, searchAddress } = require('../../web/src/lib/search-preview') as {
  cutForSearch: (text: string, max: number) => string;
  searchAddress: (url: string) => string;
};

describe('how a result looks on a search page', () => {
  it('leaves a short text alone', () => {
    expect(cutForSearch('Fresh bread', 60)).toBe('Fresh bread');
  });

  it('cuts a long one between words and says so', () => {
    expect(cutForSearch('Fresh bread every morning in Casablanca', 20)).toBe('Fresh bread every…');
    expect(cutForSearch('a'.repeat(30), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('shows the address as site and path, readable', () => {
    expect(searchAddress('https://www.a.example/fiche-de-r%C3%A9ception/')).toBe(
      'a.example › fiche-de-réception',
    );
    expect(searchAddress('https://a.example/')).toBe('a.example');
    expect(searchAddress('not an address')).toBe('not an address');
  });
});
