import { readSiteBrand, stylesheetUrls } from './site-brand';

const page = (head: string, body = '', lang = 'en') =>
  `<!doctype html><html lang="${lang}"><head>${head}</head><body>${body}</body></html>`;
const BASE = 'https://acme.example/';

describe('reading a website for the brand kit', () => {
  it('takes the name from the site name, else from the start of the title', () => {
    expect(
      readSiteBrand(
        page('<meta property="og:site_name" content="Acme Studio"><title>Home | Other</title>'),
        BASE,
      ).name,
    ).toBe('Acme Studio');
    expect(
      readSiteBrand(page('<title>Acme Studio | Web design in Marrakech</title>'), BASE).name,
    ).toBe('Acme Studio');
    expect(readSiteBrand(page(''), BASE).name).toBeNull();
  });

  it('takes the description', () => {
    expect(
      readSiteBrand(page('<meta name="description" content="  We build   websites. ">'), BASE)
        .description,
    ).toBe('We build websites.');
  });

  it('reads the language and ignores the ones the app does not write', () => {
    expect(readSiteBrand(page('', '', 'fr-MA'), BASE).language).toBe('fr');
    expect(readSiteBrand(page('', '', 'ar'), BASE).language).toBe('ar');
    expect(readSiteBrand(page('', '', 'de'), BASE).language).toBeNull();
  });

  it('finds the brand colours by how often a real colour is used, not greys or white', () => {
    const css = `
      .a{color:#e11d48} .b{background:#E11D48} .c{border-color:#e11d48} .d{color:#e11d48}
      .e{background:#ffffff} .f{background:#fff} .g{color:#000} .h{color:#f1f5f9} .i{color:#64748b}
      .j{background:#0ea5e9} .k{color:#0ea5e9} .l{background:#0b1220} .m{color:#0b1220} .n{color:#0b1220}`;
    const { colors } = readSiteBrand(page(`<style>${css}</style>`), BASE);
    expect(colors.primary).toBe('#E11D48');
    expect(colors.accent).toBe('#0EA5E9');
    expect(colors.secondary).toBe('#0B1220');
  });

  it('lets the browser theme colour win, and understands short hex and rgb()', () => {
    const a = readSiteBrand(
      page(
        '<meta name="theme-color" content="#0a7"><style>.a{color:#e11d48}.b{color:#e11d48}</style>',
      ),
      BASE,
    );
    expect(a.colors.primary).toBe('#00AA77');
    const b = readSiteBrand(
      page('<style>.a{color:rgb(225, 29, 72)}.b{color:rgb(225,29,72)}</style>'),
      BASE,
    );
    expect(b.colors.primary).toBe('#E11D48');
  });

  it('does not offer two almost identical colours', () => {
    const { colors } = readSiteBrand(
      page('<style>.a{color:#e11d48}.b{color:#e11d48}.c{color:#e21e49}.d{color:#e31f4a}</style>'),
      BASE,
    );
    expect(colors.primary).toBe('#E11D48');
    expect(colors.accent).toBeUndefined();
  });

  it('also uses the colours of linked style sheets', () => {
    const { colors } = readSiteBrand(page(''), BASE, ['.a{color:#7c3aed}.b{color:#7c3aed}']);
    expect(colors.primary).toBe('#7C3AED');
  });

  it('picks the best logo picture and makes the address absolute', () => {
    const html = page(
      `<link rel="icon" href="/favicon.png"><meta property="og:image" content="/share.jpg">
       <link rel="apple-touch-icon" href="/touch.png">`,
      '<img class="site-logo" src="/img/logo.png">',
    );
    expect(readSiteBrand(html, BASE).logoUrl).toBe('https://acme.example/touch.png');
    expect(
      readSiteBrand(
        page('<link rel="icon" href="/favicon.png">', '<img alt="Acme logo" src="logo.webp">'),
        BASE,
      ).logoUrl,
    ).toBe('https://acme.example/logo.webp');
    expect(readSiteBrand(page('<link rel="icon" href="/favicon.png">'), BASE).logoUrl).toBe(
      'https://acme.example/favicon.png',
    );
    expect(
      readSiteBrand(page('<meta property="og:image" content="/share.jpg">'), BASE).logoUrl,
    ).toBe('https://acme.example/share.jpg');
  });

  it('skips pictures the library cannot hold and unsafe addresses', () => {
    const html = page(
      `<link rel="apple-touch-icon" href="javascript:alert(1)"><link rel="icon" href="/logo.svg">
       <link rel="shortcut icon" href="/favicon.ico"><link rel="icon" href="data:image/png;base64,AAAA">`,
    );
    expect(readSiteBrand(html, BASE).logoUrl).toBeNull();
  });

  it('finds social pages, ignoring share buttons', () => {
    const body = `
      <a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a>
      <a href="https://www.facebook.com/acme.studio">fb</a>
      <a href="https://instagram.com/acme.studio/">ig</a>
      <a href="https://twitter.com/intent/tweet?text=x">tweet</a>
      <a href="https://twitter.com/acme">x</a>
      <a href="https://www.linkedin.com/company/acme/">in</a>
      <a href="https://www.youtube.com/@acme">yt</a>
      <a href="https://www.tiktok.com/@acme">tt</a>
      <a href="https://evil.example/facebook.com/x">nope</a>
      <a href="http://facebook.com/second">second</a>`;
    expect(readSiteBrand(page('', body), BASE).socials).toEqual({
      facebook: 'https://www.facebook.com/acme.studio',
      instagram: 'https://instagram.com/acme.studio/',
      x: 'https://twitter.com/acme',
      linkedin: 'https://www.linkedin.com/company/acme/',
      youtube: 'https://www.youtube.com/@acme',
      tiktok: 'https://www.tiktok.com/@acme',
    });
  });

  it('lists up to two style sheets to read', () => {
    const html = page(
      `<link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="https://cdn.example/b.css">
       <link rel="stylesheet" href="/c.css"><link rel="stylesheet" href="javascript:x">`,
    );
    expect(stylesheetUrls(html, BASE)).toEqual([
      'https://acme.example/a.css',
      'https://cdn.example/b.css',
    ]);
  });

  it('copes with a page that is not HTML at all', () => {
    const r = readSiteBrand('not html', BASE);
    expect(r).toMatchObject({
      name: null,
      description: null,
      logoUrl: null,
      colors: {},
      socials: {},
    });
  });
});
