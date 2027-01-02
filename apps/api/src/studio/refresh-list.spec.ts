import { RefreshListService, staleArticles } from './refresh-list';

const NOW = new Date('2027-01-10T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const row = (id: string, updatedAt: Date, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Article ${id}`,
  language: 'en',
  updatedAt,
  approvalStatus: 'APPROVED',
  ...extra,
});

describe('staleArticles', () => {
  it('keeps only articles untouched for 90 days or more, oldest first', () => {
    const out = staleArticles(
      [row('new', daysAgo(10)), row('old', daysAgo(200)), row('mid', daysAgo(100))],
      NOW,
    );
    expect(out.map((a) => a.id)).toEqual(['old', 'mid']);
    expect(out[0].ageDays).toBe(200);
  });

  it('includes an article exactly at the limit and excludes one day short', () => {
    expect(staleArticles([row('a', daysAgo(90))], NOW)).toHaveLength(1);
    expect(staleArticles([row('b', daysAgo(89))], NOW)).toHaveLength(0);
  });

  it('marks how urgent it is', () => {
    const [a, b] = staleArticles([row('a', daysAgo(400)), row('b', daysAgo(120))], NOW);
    expect(a.urgency).toBe('high');
    expect(b.urgency).toBe('medium');
  });

  it('returns at most 50', () => {
    const many = Array.from({ length: 80 }, (_, i) => row(String(i), daysAgo(100 + i)));
    expect(staleArticles(many, NOW)).toHaveLength(50);
  });
});

describe('RefreshListService', () => {
  it('reads only this organization’s articles that are approved', async () => {
    const findMany = jest.fn().mockResolvedValue([row('x', daysAgo(300))]);
    const svc = new RefreshListService({ contentPiece: { findMany } } as never);
    const out = await svc.list('org-1', NOW);
    expect(out).toHaveLength(1);
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      organizationId: 'org-1',
      kind: 'ARTICLE',
      approvalStatus: 'APPROVED',
    });
  });
});
