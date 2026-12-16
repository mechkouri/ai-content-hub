import { SavedService, savedInput } from './saved.service';

function make(rows: { key: string; value: string; updatedAt: Date }[] = []) {
  const prisma = {
    seoSaved: {
      findMany: jest.fn().mockResolvedValue(rows),
      upsert: jest.fn().mockResolvedValue({ updatedAt: new Date('2026-12-16T10:00:00Z') }),
    },
  };
  return { prisma, service: new SavedService(prisma as any) };
}

describe('saved SEO data', () => {
  it('returns only this organization’s entries, with their time', async () => {
    const { prisma, service } = make([
      { key: 'seoPlan', value: '{}', updatedAt: new Date('2026-12-01T00:00:00Z') },
    ]);
    expect(await service.list('org1')).toEqual({
      seoPlan: { value: '{}', at: '2026-12-01T00:00:00.000Z' },
    });
    expect(prisma.seoSaved.findMany.mock.calls[0][0].where).toEqual({ organizationId: 'org1' });
  });

  it('writes one entry per organization and name', async () => {
    const { prisma, service } = make();
    expect(await service.put('org1', 'siteReport', '[]')).toEqual({
      at: '2026-12-16T10:00:00.000Z',
    });
    expect(prisma.seoSaved.upsert.mock.calls[0][0].where).toEqual({
      organizationId_key: { organizationId: 'org1', key: 'siteReport' },
    });
  });

  it('accepts only the known names and a limited size', () => {
    expect(savedInput.safeParse({ key: 'searches.bing', value: '[]' }).success).toBe(true);
    expect(savedInput.safeParse({ key: 'anything', value: '[]' }).success).toBe(false);
    expect(savedInput.safeParse({ key: 'seoPlan', value: 'x'.repeat(900_001) }).success).toBe(
      false,
    );
  });
});
