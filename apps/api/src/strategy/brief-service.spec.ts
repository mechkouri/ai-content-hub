import { UnsafeUrlError } from '../sources/safe-fetch';
import { briefSchema } from './brief';
import { StrategyService } from './strategy.service';

const GOOD = {
  title: 'Normes HACCP : 7 étapes simples pour être en règle 2026',
  metaDescription:
    'Normes HACCP trop complexes ? Découvrez les étapes clés, la traçabilité et le plan de nettoyage pour rester conforme sans stress. Apprenez vite.',
  relatedKeywords: ['plan de maîtrise sanitaire', 'traçabilité alimentaire', 'hygiène cuisine'],
  outline: [
    { level: 2, heading: 'Que sont les normes HACCP pour un artisan ?' },
    { level: 2, heading: 'Comment appliquer les normes HACCP au quotidien ?' },
    { level: 3, heading: 'Relevés de température : que faut-il noter ?' },
    { level: 2, heading: 'Quel plan de nettoyage mettre en place ?' },
    { level: 2, heading: 'Comment assurer la traçabilité des produits ?' },
    { level: 2, heading: 'Quelles erreurs éviter lors d’un contrôle ?' },
    { level: 2, heading: 'Comment gagner du temps avec un outil connecté ?' },
  ],
};
const BAD = {
  ...GOOD,
  title: 'Un guide complet pour tout comprendre aux règles sanitaires en 2026',
};

function make(answers: object[], fetch?: (url: string) => Promise<any>) {
  const prisma = {
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Normes HACCP' }) },
    brandKit: {
      findFirst: jest.fn().mockResolvedValue({ description: 'Application pour artisans.' }),
    },
    contentPiece: { findMany: jest.fn().mockResolvedValue([]) },
  };
  let call = 0;
  const ai = {
    generateJson: jest.fn(async (_ctx: unknown, o: any) => ({
      data: o.schema.parse(answers[Math.min(call++, answers.length - 1)]),
      model: 'fake',
      provider: 'fake',
    })),
  };
  const service = new StrategyService(
    prisma as any,
    { fetch: fetch ?? (async () => ({})) } as any,
    ai as any,
    async () => null,
  );
  return { service, prisma, ai };
}

const input = { keyword: 'normes HACCP', language: 'fr' as const };

describe('StrategyService.brief', () => {
  it('uses one generation when the first answer follows the rules', async () => {
    const { service, ai, prisma } = make([GOOD]);
    const out = await service.brief('org1', 'u1', input);
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
    expect(out.brief.title).toBe(GOOD.title);
    expect(out.problems).toEqual([]);
    expect(out.checks.every((c) => c.ok || c.soft)).toBe(true);
    // only this organization's own details are read, and they are the context given to the model
    expect(prisma.brandKit.findFirst.mock.calls[0][0].where.organizationId).toBe('org1');
    expect(ai.generateJson.mock.calls[0][1].prompt).toContain('Application pour artisans.');
  });

  it('asks once more, naming what was wrong, and keeps the better answer', async () => {
    const { service, ai } = make([BAD, GOOD]);
    const out = await service.brief('org1', 'u1', input);
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(ai.generateJson.mock.calls[1][1].prompt).toMatch(/start with the exact keyword/i);
    expect(out.brief.title).toBe(GOOD.title);
    expect(out.problems).toEqual([]);
  });

  it('never makes more than two attempts, and reports what is still wrong', async () => {
    const { service, ai } = make([BAD]);
    const out = await service.brief('org1', 'u1', input);
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(out.problems.length).toBeGreaterThan(0);
    expect(out.checks.some((c) => !c.ok && !c.soft)).toBe(true);
  });

  it('shortens a description that stays too long after the retry', async () => {
    const long = {
      ...GOOD,
      metaDescription:
        'Comment appliquer les normes HACCP sans stress ? Découvrez des relevés automatisés, une traçabilité centralisée et un accompagnement humain adapté aux métiers de bouche. Apprenez vite.',
    };
    const { service, ai } = make([long]);
    const out = await service.brief('org1', 'u1', input);
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(out.brief.metaDescription.length).toBeLessThanOrEqual(155);
    expect(out.brief.metaDescription).toMatch(/normes HACCP/);
    expect(out.checks.find((c) => c.id === 'metaLength')?.ok).toBe(true);
    expect(out.problems).toEqual([]);
  });

  it('reads a competitor page and passes its title, summary and outline on', async () => {
    const { service, ai } = make([GOOD], async () => ({
      finalUrl: 'https://rival.example/haccp',
      contentType: 'text/html',
      body: '<html><head><title>HACCP : le guide</title><meta name="description" content="Tout sur le HACCP."></head><body><h2>Définition</h2></body></html>',
    }));
    const out = await service.brief('org1', 'u1', {
      ...input,
      competitorUrl: 'https://rival.example/haccp',
    });
    expect(out.competitor).toMatchObject({
      url: 'https://rival.example/haccp',
      title: 'HACCP : le guide',
    });
    const prompt = ai.generateJson.mock.calls[0][1].prompt;
    expect(prompt).toContain('Tout sur le HACCP.');
    expect(prompt).toContain('H2: Définition');
  });

  it('still makes the brief when the competitor page cannot be read', async () => {
    const { service } = make([GOOD], async () => {
      throw new UnsafeUrlError('private');
    });
    const out = await service.brief('org1', 'u1', { ...input, competitorUrl: 'http://localhost' });
    expect(out.competitor).toBeNull();
    expect(out.competitorError).toMatch(/not allowed/);
    expect(out.brief.title).toBe(GOOD.title);
  });

  it('lets the user’s own words about the business replace the saved ones', async () => {
    const { service, ai } = make([GOOD]);
    await service.brief('org1', 'u1', { ...input, business: 'Une boulangerie de quartier.' });
    const prompt = ai.generateJson.mock.calls[0][1].prompt;
    expect(prompt).toContain('Une boulangerie de quartier.');
    expect(prompt).not.toContain('Application pour artisans.');
  });

  it('accepts a model answer with odd levels without failing', () => {
    expect(() =>
      briefSchema.parse({ ...GOOD, outline: [{ level: 'H2', heading: 'Un titre ?' }] }),
    ).not.toThrow();
  });
});
