import { removeContactNoise } from './contact-noise';

const article = (over: Record<string, unknown> = {}) => ({
  introduction:
    'Une agence web à Marrakech vous aide à être trouvé. Nos équipes sont basées à 31.63°N · 8.00°W · GMT+1. Écrivez-nous à contact@mediaelegant.com.',
  sections: [
    {
      heading: 'Où se trouve l’agence ?',
      body: 'MediaElegant est implantée à Marrakech, aux coordonnées 31.63°N · 8.00°W, fuseau horaire GMT+1. Cet ancrage local facilite les échanges.',
    },
    {
      heading: 'Que faire ?',
      body: 'Vérifiez votre fiche Google. Appelez le +212 675 267 298 pour un avis.',
    },
  ],
  conclusion: 'Contactez-nous à contact@mediaelegant.com ou au +212 675 267 298.',
  faq: [
    { question: 'Comment contacter l’agence ?', answer: 'Écrivez à contact@mediaelegant.com.' },
  ],
  ...over,
});

describe('keeping contact details out of the running text', () => {
  it('removes coordinates, time zones, emails and phone numbers from the introduction and sections', () => {
    const { article: out, removed } = removeContactNoise(article());
    expect(out.introduction).toBe('Une agence web à Marrakech vous aide à être trouvé.');
    expect(out.sections[0].body).toBe('Cet ancrage local facilite les échanges.');
    expect(out.sections[1].body).toBe('Vérifiez votre fiche Google.');
    expect(removed).toBe(4);
  });

  it('keeps them in the closing call to action and the FAQ, where they belong', () => {
    const { article: out } = removeContactNoise(article());
    expect(out.conclusion).toContain('contact@mediaelegant.com');
    expect(out.faq[0].answer).toContain('contact@mediaelegant.com');
  });

  it('never empties a part of the article, and leaves lists and tables alone', () => {
    const only = article({
      introduction: 'Écrivez-nous à contact@mediaelegant.com.',
      sections: [
        {
          heading: 'Contact',
          body: '- Email : contact@mediaelegant.com\n- Téléphone : +212 675 267 298',
        },
      ],
    });
    const { article: out, removed } = removeContactNoise(only);
    expect(out.introduction).toBe('Écrivez-nous à contact@mediaelegant.com.');
    expect(out.sections[0].body).toContain('contact@mediaelegant.com');
    expect(removed).toBe(0);
  });

  it('leaves ordinary numbers, years and prices alone', () => {
    const plain = article({
      introduction: 'En 2026, plus de 120 projets ont coûté 5 000 MAD en moyenne.',
      sections: [{ heading: 'A', body: 'Comptez 3 à 5 jours. Le site pèse 1.5 Mo.' }],
    });
    const { article: out, removed } = removeContactNoise(plain);
    expect(out.introduction).toBe(plain.introduction);
    expect(out.sections[0].body).toBe(plain.sections[0].body);
    expect(removed).toBe(0);
  });
});
