import { hasName, photoFileName, pickByWords, readPicks } from './photo-pick';

const photos = [
  { id: 'a', filename: 'cuisine nettoyage IMG_0012.jpg' },
  { id: 'b', filename: 'reception marchandises camion.jpg' },
  { id: 'c', filename: 'equipe formation.jpg' },
];

describe('choosing a photo of the client for an article', () => {
  it('only counts names that say what is in the photo', () => {
    expect(photos.every((p) => hasName(p.filename))).toBe(true);
    for (const name of [
      'IMG_1234.jpg',
      'DSC 0001.png',
      'WhatsApp Image 2026-01-02 at 10.11.jpeg',
    ]) {
      expect(hasName(name)).toBe(false);
    }
    expect(hasName('مطبخ نظيف.jpg')).toBe(true);
  });

  it('takes the AI answer, never the same photo twice and nothing out of the list', () => {
    const answer = {
      picks: [
        { picture: 1, photo: 2, alt: 'Un <b>camion</b>' },
        { picture: 2, photo: 2, alt: '' },
        { picture: 3, photo: 9, alt: '' },
      ],
    };
    expect(readPicks(['x', 'y', 'z'], photos, answer)).toEqual([
      { assetId: 'b', alt: 'Un camion' },
      null,
      null,
    ]);
  });

  it('matches shared words when the AI cannot answer, and prefers no photo to a wrong one', () => {
    expect(
      pickByWords(
        ['Nettoyage de la cuisine', 'La réception des marchandises', 'Fiscalité'],
        photos,
      ),
    ).toEqual([{ assetId: 'a', alt: '' }, { assetId: 'b', alt: '' }, null]);
  });
});

describe('the name the AI gives a photo', () => {
  it('is a few plain words, kept as a file name', () => {
    expect(photoFileName(' Cuisine  professionnelle, <b>nettoyage</b> du sol. ')).toBe(
      'Cuisine professionnelle nettoyage du sol.jpg',
    );
  });

  it('is refused when it says nothing', () => {
    expect(photoFileName('photo')).toBeNull();
    expect(photoFileName('')).toBeNull();
  });
});
