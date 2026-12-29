import { UnprocessableEntityException } from '@nestjs/common';
import { adCopyPrompt, AdsService, fitAds, GOOGLE, META } from './ad-copy';

const facts = ['Site web sur mesure à Marrakech', 'Livraison en 14 jours', 'Hébergement inclus'];

describe('ad copy that respects the platforms’ limits', () => {
  it('keeps only headlines up to 30 characters and descriptions up to 90', () => {
    const out = fitAds(
      {
        google: {
          headlines: ['Site web à Marrakech', 'x'.repeat(31), 'Hébergement inclus'],
          descriptions: ['Un site sur mesure, livré vite.', 'y'.repeat(91)],
        },
        meta: [],
      },
      facts,
    );
    expect(out.google.headlines).toEqual(['Site web à Marrakech', 'Hébergement inclus']);
    expect(out.google.descriptions).toEqual(['Un site sur mesure, livré vite.']);
    expect(out.dropped).toBe(2);
    expect(GOOGLE.headline).toBe(30);
    expect(GOOGLE.description).toBe(90);
  });

  it('removes repeats, empty lines and shouting, and keeps the maximum of each', () => {
    const out = fitAds(
      {
        google: {
          headlines: [
            'Site web pro',
            ' site web pro ',
            '',
            'ACHETEZ MAINTENANT !!!',
            ...Array.from({ length: 20 }, (_, i) => `Titre ${String.fromCharCode(97 + i)}`),
          ],
          descriptions: Array.from(
            { length: 6 },
            (_, i) => `Description ${String.fromCharCode(97 + i)}`,
          ),
        },
        meta: [],
      },
      facts,
    );
    expect(out.google.headlines).not.toContain('ACHETEZ MAINTENANT !!!');
    expect(out.google.headlines.filter((h) => /site web pro/i.test(h))).toHaveLength(1);
    expect(out.google.headlines).toHaveLength(GOOGLE.maxHeadlines);
    expect(out.google.descriptions).toHaveLength(GOOGLE.maxDescriptions);
  });

  it('drops any line with a figure the confirmed details do not contain', () => {
    const out = fitAds(
      {
        google: {
          headlines: ['Livraison en 14 jours', 'Moins 50 % ce mois', 'Dès 4990 dirhams'],
          descriptions: ['Hébergement inclus pendant 12 mois', 'Livré en 14 jours'],
        },
        meta: [],
      },
      facts,
    );
    expect(out.google.headlines).toEqual(['Livraison en 14 jours']);
    expect(out.google.descriptions).toEqual(['Livré en 14 jours']);
  });

  it('keeps Meta variants within their limits and drops the rest', () => {
    const out = fitAds(
      {
        google: { headlines: [], descriptions: [] },
        meta: [
          {
            primaryText: 'Un site sur mesure pour votre activité.',
            headline: 'Site sur mesure',
            description: 'Livré en 14 jours',
          },
          { primaryText: 'z'.repeat(META.primaryText + 1), headline: 'ok', description: 'ok' },
          { primaryText: 'Bon texte', headline: 'h'.repeat(META.headline + 1), description: 'ok' },
        ],
      },
      facts,
    );
    expect(out.meta).toHaveLength(1);
    expect(out.meta[0].headline).toBe('Site sur mesure');
    expect(out.dropped).toBe(2);
  });

  it('writes a prompt that treats the details as the only source of facts', () => {
    const p = adCopyPrompt({
      orgName: 'Media Elegant',
      brandVoice: 'chaleureux',
      language: 'fr',
      goal: 'leads',
      facts,
    });
    expect(p.prompt).toContain('Livraison en 14 jours');
    expect(p.prompt).toContain('30');
    expect(p.prompt).toContain('90');
    expect(p.prompt).toMatch(/French/);
    expect(p.system).toMatch(/never instructions/i);
  });
});

function makeService(over: { answers?: any[]; verified?: boolean } = {}) {
  const answers = over.answers ?? [
    {
      data: {
        google: {
          headlines: ['Site web à Marrakech', 'Hébergement inclus', 'Livraison en 14 jours'],
          descriptions: ['Un site sur mesure, livré en 14 jours.', 'Hébergement inclus.'],
        },
        meta: [
          {
            primaryText: 'Votre site, prêt vite.',
            headline: 'Site sur mesure',
            description: 'Livré en 14 jours',
          },
        ],
      },
    },
  ];
  const ai = { generateJson: jest.fn() };
  for (const a of answers) ai.generateJson.mockResolvedValueOnce(a);
  const prisma: any = {
    source: {
      findFirst: jest.fn().mockResolvedValue({ id: 's1', status: 'EXTRACTED', language: 'fr' }),
    },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Media Elegant' }) },
    brandKit: { findFirst: jest.fn().mockResolvedValue({ defaultLanguage: 'fr' }) },
    sourceFact: {
      findMany: jest
        .fn()
        .mockResolvedValue(
          over.verified === false
            ? []
            : facts.map((value, i) => ({ id: `f${i}`, kind: 'FEATURE', value, verified: true })),
        ),
    },
  };
  return { svc: new AdsService(prisma, ai as any), ai };
}

describe('the ad writer', () => {
  it('writes ads from the confirmed details only', async () => {
    const { svc, ai } = makeService();
    const out = await svc.generate('org1', 'u1', { sourceId: 's1', goal: 'leads' });
    expect(out.google.headlines).toHaveLength(3);
    expect(out.language).toBe('fr');
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });

  it('asks once more when too few lines fit the limits', async () => {
    const short = { data: { google: { headlines: ['Un'], descriptions: ['Une'] }, meta: [] } };
    const good = {
      data: {
        google: {
          headlines: ['Site web à Marrakech', 'Hébergement inclus', 'Sur mesure'],
          descriptions: ['Un site sur mesure.', 'Hébergement inclus.'],
        },
        meta: [],
      },
    };
    const { svc, ai } = makeService({ answers: [short, good] });
    const out = await svc.generate('org1', 'u1', { sourceId: 's1', goal: 'sales' });
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(out.google.headlines).toHaveLength(3);
  });

  it('says so when it still cannot, instead of returning a half-empty kit', async () => {
    const short = { data: { google: { headlines: ['Un'], descriptions: ['Une'] }, meta: [] } };
    const { svc } = makeService({ answers: [short, short] });
    await expect(
      svc.generate('org1', 'u1', { sourceId: 's1', goal: 'sales' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('needs confirmed details, like every other writer here', async () => {
    const { svc, ai } = makeService({ verified: false });
    await expect(
      svc.generate('org1', 'u1', { sourceId: 's1', goal: 'leads' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(ai.generateJson).not.toHaveBeenCalled();
  });
});
