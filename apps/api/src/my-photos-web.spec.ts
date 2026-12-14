export {};

// The web app has no test runner of its own, so its pure helpers are tested here.
const photos = require('../../web/src/lib/my-photos');
const pictures = require('../../web/src/lib/article-pictures');

describe('adding a folder of photos', () => {
  it('names each photo from its folders and its file', () => {
    expect(photos.photoName('Photos/cuisine/nettoyage_sol.JPG', 'nettoyage_sol.JPG')).toBe(
      'cuisine nettoyage sol.jpg',
    );
    expect(photos.photoName('', 'camion.png')).toBe('camion.jpg');
  });

  it('takes only pictures', () => {
    const files = ['a.jpg', 'b.PNG', 'c.webp', 'd.heic', 'e.pdf', '._f.jpg'];
    expect(files.filter(photos.isPicture)).toEqual(['a.jpg', 'b.PNG', 'c.webp']);
  });
});

describe('replacing the pictures of an article', () => {
  it('removes the picture paragraphs and nothing else', () => {
    const id = '33333333-3333-4333-8333-333333333333';
    const article = {
      introduction: `Bonjour.\n\n![a](media:${id} "credit")`,
      conclusion: 'Fin.',
      sections: [{ heading: 'H', body: `![b](media:${id})\n\nTexte.`, subsections: [] }],
    };
    const out = pictures.removePictures(article);
    expect(out.introduction).toBe('Bonjour.');
    expect(out.sections[0].body).toBe('Texte.');
    expect(pictures.hasPictures(out)).toBe(false);
    expect(article.introduction).toContain('media:');
  });
});
