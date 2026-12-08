import { ArticlePlanService } from './article-plan.service';

const NOW = new Date('2026-12-08T10:00:00Z');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

function make() {
  let row: any = null;
  const matches = (where: any) =>
    !!row &&
    Object.entries(where).every(([k, v]: [string, any]) =>
      k === 'nextRunAt' ? row.nextRunAt <= v.lte : row[k] === v,
    );
  const prisma = {
    source: {
      findFirst: jest.fn(async ({ where }: any) =>
        where.organizationId === 'org1' && where.id === 's1' ? { id: 's1' } : null,
      ),
    },
    membership: { findFirst: jest.fn().mockResolvedValue({ id: 'm' }) },
    articlePlan: {
      findUnique: async ({ where }: any) => (matches(where) ? row : null),
      findMany: async ({ where }: any) => (matches(where) ? [row] : []),
      upsert: async ({ create, update }: any) =>
        (row = row ? { ...row, ...update } : { id: 'p1', enabled: true, ...create }),
      update: async ({ data }: any) => (row = { ...row, ...data }),
      updateMany: async ({ where, data }: any) => {
        if (!matches(where)) return { count: 0 };
        row = { ...row, ...data };
        return { count: 1 };
      },
      deleteMany: async () => ((row = null), { count: 1 }),
    },
  };
  const studio = { generate: jest.fn().mockResolvedValue({ piece: { id: 'c1' } }) };
  const service = new ArticlePlanService(prisma as any, studio as any);
  return { service, studio, prisma, row: () => row };
}

const input = {
  sourceId: 's1',
  language: 'fr' as const,
  items: [
    { title: 'Premier guide', instructions: 'Répondre en 7 points' },
    { title: 'Second guide', instructions: '' },
  ],
};

describe('weekly drafts from a strategy', () => {
  it('writes one draft when due, then waits a week', async () => {
    const { service, studio, row } = make();
    await service.save('org1', 'u1', input, NOW);
    await service.runDue(NOW);
    await service.runDue(days(6));
    expect(studio.generate).toHaveBeenCalledTimes(1);
    const [org, user, dto] = studio.generate.mock.calls[0];
    expect([org, user, dto.sourceId, dto.kind]).toEqual(['org1', 'u1', 's1', 'ARTICLE']);
    expect(dto.options.language).toBe('fr');
    expect(dto.options.primaryKeyword).toBe('Premier guide');
    // AI-written text counts as confirmed when it is typed as instructions, so no figures go in.
    expect(dto.options.instructions).not.toMatch(/\d/);
    expect(row().items[0]).toMatchObject({ status: 'done', contentId: 'c1' });
    expect(row().nextRunAt).toEqual(days(7));
    await service.runDue(days(7));
    expect(row().items[1].status).toBe('done');
    expect(row().enabled).toBe(false);
  });

  it('tries again the next day, and moves on after three failures', async () => {
    const { service, studio, row } = make();
    studio.generate.mockRejectedValue(new Error('Daily limit reached'));
    await service.save('org1', 'u1', input, NOW);
    await service.runDue(NOW);
    expect(row()).toMatchObject({ lastError: 'Daily limit reached', nextRunAt: days(1) });
    await service.runDue(days(1));
    await service.runDue(days(2));
    expect(row().items.map((i: any) => i.status)).toEqual(['failed', 'pending']);
  });

  it('stops when its author left, and never uses another organization’s document', async () => {
    const { service, studio, prisma, row } = make();
    await expect(service.save('org2', 'u1', input, NOW)).rejects.toThrow('Document not found');
    await service.save('org1', 'u1', input, NOW);
    prisma.membership.findFirst.mockResolvedValue(null);
    await service.runDue(NOW);
    expect(studio.generate).not.toHaveBeenCalled();
    expect(row().enabled).toBe(false);
  });
});
