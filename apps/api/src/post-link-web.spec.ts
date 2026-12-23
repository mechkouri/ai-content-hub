/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const links = require('../../web/src/lib/post-link') as {
  postLink: (url: string | null | undefined) => string | null;
};

describe('the link to a published post', () => {
  it('gives the address of a normal web page back', () => {
    expect(links.postLink('https://mediaelegant.com/fr/blog/agence-web')).toBe(
      'https://mediaelegant.com/fr/blog/agence-web',
    );
    expect(links.postLink('http://example.test/p/1')).toBe('http://example.test/p/1');
    expect(links.postLink('  https://example.test/p/1  ')).toBe('https://example.test/p/1');
  });

  it('gives nothing when there is no address or it is not a web page', () => {
    expect(links.postLink(null)).toBeNull();
    expect(links.postLink(undefined)).toBeNull();
    expect(links.postLink('')).toBeNull();
    expect(links.postLink('not a link')).toBeNull();
    expect(links.postLink('/relative/path')).toBeNull();
  });

  it('never gives back an address that runs code or opens a file', () => {
    expect(links.postLink('javascript:alert(1)')).toBeNull();
    expect(links.postLink('JaVaScRiPt:alert(1)')).toBeNull();
    expect(links.postLink('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(links.postLink('file:///etc/passwd')).toBeNull();
    expect(links.postLink('ftp://example.test/x')).toBeNull();
  });
});
