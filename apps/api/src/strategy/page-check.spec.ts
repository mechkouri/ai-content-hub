import { checkPage } from './page-check';

const page = (title: string, h1: string, body: string, meta = '') =>
  `<html><head><title>${title}</title><meta name="description" content="${meta}"></head>` +
  `<body><nav>plan de maitrise sanitaire</nav><h1>${h1}</h1>${body}</body></html>`;

const failed = (html: string, query = 'plan de maitrise sanitaire') =>
  checkPage(html, query)
    .checks.filter((c) => !c.ok)
    .map((c) => c.id);

describe('what a page needs to rank for one search', () => {
  it('passes a page that answers the search everywhere and says enough', () => {
    const words = 'Le plan de maîtrise sanitaire protège vos clients. ' + 'mot '.repeat(600);
    const html = page(
      'Plan de maîtrise sanitaire',
      'Le plan de maîtrise sanitaire',
      `<p>${words}</p><h2>Faire son plan de maîtrise sanitaire</h2>`,
      'Un plan de maîtrise sanitaire expliqué.',
    );
    expect(failed(html)).toEqual([]);
  });

  it('names what is missing, ignoring the menu', () => {
    expect(failed(page('Accueil', 'Bienvenue', '<p>Texte court.</p>'))).toEqual([
      'title',
      'h1',
      'intro',
      'subheading',
      'description',
      'length',
    ]);
  });

  it('counts the words of the page', () => {
    expect(checkPage(page('t', 'Un deux', '<p>trois quatre</p>'), 'x y').words).toBe(4);
  });
});
