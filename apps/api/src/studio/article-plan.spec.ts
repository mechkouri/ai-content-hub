import { planInput } from './article-plan.controller';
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
        where.organizationId === 'org1' && ['s1', 's2'].includes(where.id)
          ? { id: where.id }
          : null,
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
  const studio = {
    generate: jest.fn().mockResolvedValue({
      piece: { id: 'c1', status: 'READY', warnings: [] },
      seoScore: 92,
      seoChecks: [{ id: 'word-count', ok: true }],
    }),
  };
  const approvals = {
    submit: jest.fn().mockResolvedValue({}),
    approve: jest.fn().mockResolvedValue({}),
  };
  const images = { generate: jest.fn().mockResolvedValue({ assetId: 'a1' }) };
  const service = new ArticlePlanService(
    prisma as any,
    studio as any,
    {} as any,
    approvals as any,
    images as any,
  );
  return { service, studio, prisma, approvals, images, row: () => row };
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

describe('a calendar with dates', () => {
  const dated = {
    sourceId: 's1',
    language: 'fr' as const,
    items: [
      {
        title: 'Premier guide',
        instructions: '',
        keyword: 'guide haccp',
        metaTitle: 'Guide HACCP',
        metaDescription: 'Le guide.',
        date: '2026-12-10',
      },
      { title: 'Second guide', instructions: '', date: '2026-12-11' },
      { title: 'Troisième guide', instructions: '', date: '2026-12-11' },
    ],
  };
  const at = (day: string) => new Date(`${day}T06:00:00Z`);

  it('writes each article on its day, one a day at most, with its keyword and meta tags', async () => {
    const { service, studio, row } = make();
    await service.save('org1', 'u1', dated, NOW);
    expect(row().nextRunAt).toEqual(at('2026-12-10'));
    await service.runDue(NOW);
    expect(studio.generate).not.toHaveBeenCalled();
    await service.runDue(at('2026-12-10'));
    expect(studio.generate.mock.calls[0][2].options).toMatchObject({
      primaryKeyword: 'guide haccp',
      seoTitle: 'Guide HACCP',
      metaDescription: 'Le guide.',
    });
    expect(row().nextRunAt).toEqual(at('2026-12-11'));
    await service.runDue(at('2026-12-11'));
    expect(row().nextRunAt).toEqual(at('2026-12-12'));
  });

  it('keeps what was already written when the table is saved again', async () => {
    const { service, row } = make();
    await service.save('org1', 'u1', dated, NOW);
    await service.runDue(at('2026-12-10'));
    await service.save('org1', 'u1', dated, at('2026-12-10'));
    expect(row().items[0]).toMatchObject({ status: 'done', contentId: 'c1' });
    expect(row().items[1].status).toBe('pending');
    expect(row().nextRunAt).toEqual(at('2026-12-11'));
  });
});

describe('a document for each row', () => {
  const rows = {
    ...input,
    items: [
      { title: 'Premier guide', instructions: '', sourceId: 's2' },
      { title: 'Second guide', instructions: '' },
    ],
  };

  it('writes a row from its own document, and the others from the calendar’s', async () => {
    const { service, studio } = make();
    await service.save('org1', 'u1', rows, NOW);
    await service.runDue(NOW);
    await service.runDue(days(7));
    expect(studio.generate.mock.calls.map((c) => c[2].sourceId)).toEqual(['s2', 's1']);
  });

  it('refuses a row pointing at another organization’s document', async () => {
    const { service } = make();
    const bad = { ...input, items: [{ title: 'Guide', instructions: '', sourceId: 'other' }] };
    await expect(service.save('org1', 'u1', bad, NOW)).rejects.toThrow('Document not found');
  });

  it('keeps the row’s document when the request is read', () => {
    const id = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';
    const out = planInput.parse({
      sourceId: id,
      language: 'fr',
      items: [{ title: 'Guide', sourceId: id }],
    });
    expect(out.items[0].sourceId).toBe(id);
  });
});

describe('a draft cut off by a restart', () => {
  it('is tried again within the hour, not a week later', async () => {
    const { service, studio, prisma, row } = make();
    await service.save('org1', 'u1', input, NOW);
    // The server stops while the article is being written: nothing is saved after the claim.
    prisma.membership.findFirst.mockRejectedValueOnce(new Error('restart'));
    await service.runDue(NOW);
    expect(row().nextRunAt.getTime()).toBeLessThanOrEqual(NOW.getTime() + 3_600_000);
    await service.runDue(new Date(NOW.getTime() + 3_600_000));
    expect(studio.generate).toHaveBeenCalledTimes(1);
    expect(row().items[0].status).toBe('done');
  });
});

describe('posts announcing each article', () => {
  const withPosts = {
    ...input,
    items: [
      {
        title: 'Premier guide',
        instructions: '',
        social: ['FACEBOOK' as const, 'LINKEDIN' as const],
      },
      { title: 'Second guide', instructions: '' },
    ],
  };

  it('writes the chosen posts after the article, from the same document and language', async () => {
    const { service, studio, row } = make();
    studio.generate.mockImplementation(async (_o: string, _u: string, dto: any) => ({
      piece: { id: `id-${dto.kind}` },
    }));
    await service.save('org1', 'u1', withPosts, NOW);
    await service.runDue(NOW);
    const calls = studio.generate.mock.calls.map((c: any[]) => c[2]);
    expect(calls.map((d: any) => d.kind)).toEqual(['ARTICLE', 'FACEBOOK', 'LINKEDIN']);
    for (const d of calls.slice(1)) {
      expect(d.sourceId).toBe('s1');
      expect(d.options.language).toBe('fr');
      expect(d.options.instructions).toContain('Premier guide');
    }
    expect(row().items[0]).toMatchObject({
      status: 'done',
      contentId: 'id-ARTICLE',
      posts: [
        { kind: 'FACEBOOK', id: 'id-FACEBOOK' },
        { kind: 'LINKEDIN', id: 'id-LINKEDIN' },
      ],
    });
  });

  it('keeps the article when a post fails, and says which one', async () => {
    const { service, studio, row } = make();
    studio.generate.mockImplementation(async (_o: string, _u: string, dto: any) => {
      if (dto.kind === 'FACEBOOK') throw new Error('Daily limit reached');
      return { piece: { id: `id-${dto.kind}` } };
    });
    await service.save('org1', 'u1', withPosts, NOW);
    await service.runDue(NOW);
    expect(row().items[0]).toMatchObject({
      status: 'done',
      posts: [{ kind: 'LINKEDIN', id: 'id-LINKEDIN' }],
      postsFailed: ['FACEBOOK'],
    });
    expect(row().lastError).toBe('Daily limit reached');
    // The article is written: the next one still waits a week, not a day.
    expect(row().nextRunAt).toEqual(days(7));
  });

  it('writes no post when the article fails', async () => {
    const { service, studio } = make();
    studio.generate.mockRejectedValue(new Error('No confirmed details'));
    await service.save('org1', 'u1', withPosts, NOW);
    await service.runDue(NOW);
    expect(studio.generate).toHaveBeenCalledTimes(1);
  });

  it('keeps the posts already written when the table is saved again', async () => {
    const { service, studio, row } = make();
    studio.generate.mockImplementation(async (_o: string, _u: string, dto: any) => ({
      piece: { id: `id-${dto.kind}` },
    }));
    await service.save('org1', 'u1', withPosts, NOW);
    await service.runDue(NOW);
    await service.save('org1', 'u1', withPosts, NOW);
    expect(row().items[0].posts).toHaveLength(2);
  });

  it('accepts only the three networks', () => {
    const id = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';
    const ok = { sourceId: id, language: 'fr', items: [{ title: 'Guide', social: ['INSTAGRAM'] }] };
    expect(planInput.parse(ok).items[0].social).toEqual(['INSTAGRAM']);
    expect(() =>
      planInput.parse({ ...ok, items: [{ title: 'Guide', social: ['ARTICLE'] }] }),
    ).toThrow();
  });
});

describe('checking and approving the article on its own', () => {
  const auto = {
    sourceId: 's1',
    language: 'fr' as const,
    items: [
      { title: 'Premier guide', instructions: '', date: '2026-12-10', autoApprove: true },
      { title: 'Second guide', instructions: '', date: '2026-12-11' },
    ],
  };
  const at = (day: string) => new Date(`${day}T06:00:00Z`);

  it('accepts the setting in the plan the controller reads', () => {
    expect(
      planInput.parse({
        ...auto,
        sourceId: '123e4567-e89b-12d3-a456-426614174000',
      }).items[0].autoApprove,
    ).toBe(true);
  });

  it('submits and approves, as the person who made the plan, when the article passes the check', async () => {
    const { service, approvals, row } = make();
    await service.save('org1', 'u1', auto, NOW);
    await service.runDue(at('2026-12-10'));
    expect(approvals.submit).toHaveBeenCalledWith('org1', 'c1', 'u1', expect.any(String));
    expect(approvals.approve).toHaveBeenCalledWith('org1', 'c1', 'u1', expect.any(String));
    expect(row().items[0]).toMatchObject({ status: 'done', approval: 'approved' });
  });

  it('keeps the draft for a person when the article does not pass', async () => {
    const { service, studio, approvals, row } = make();
    studio.generate.mockResolvedValue({
      piece: { id: 'c1', status: 'READY', warnings: [] },
      seoScore: 40,
      seoChecks: [{ id: 'word-count', ok: true }],
    });
    await service.save('org1', 'u1', auto, NOW);
    await service.runDue(at('2026-12-10'));
    expect(approvals.submit).not.toHaveBeenCalled();
    expect(row().items[0]).toMatchObject({ status: 'done', approval: 'held' });
  });

  it('keeps the written article when the approval itself fails', async () => {
    const { service, approvals, row } = make();
    approvals.approve.mockRejectedValue(new Error('nope'));
    await service.save('org1', 'u1', auto, NOW);
    await service.runDue(at('2026-12-10'));
    expect(row().items[0]).toMatchObject({ status: 'done', contentId: 'c1', approval: 'held' });
  });

  it('never approves a row that did not ask for it', async () => {
    const { service, approvals } = make();
    await service.save('org1', 'u1', auto, NOW);
    await service.runDue(at('2026-12-10'));
    await service.runDue(at('2026-12-11'));
    expect(approvals.submit).toHaveBeenCalledTimes(1);
  });

  it('keeps the setting when the table is saved again', async () => {
    const { service, row } = make();
    await service.save('org1', 'u1', auto, NOW);
    await service.runDue(at('2026-12-10'));
    await service.save('org1', 'u1', auto, at('2026-12-10'));
    expect(row().items[0]).toMatchObject({ status: 'done', approval: 'approved' });
  });
});

describe('a cover picture for each written article', () => {
  const at = (day: string) => new Date(`${day}T06:00:00Z`);
  const withCover = {
    sourceId: 's1',
    language: 'fr' as const,
    items: [
      { title: 'Premier guide', instructions: '', date: '2026-12-10', cover: true },
      { title: 'Second guide', instructions: '', date: '2026-12-11' },
    ],
  };

  it('accepts the setting in the plan the controller reads', () => {
    expect(
      planInput.parse({ ...withCover, sourceId: '123e4567-e89b-12d3-a456-426614174000' }).items[0]
        .cover,
    ).toBe(true);
  });

  it('draws the cover from the article’s own image idea, as the person who made the plan', async () => {
    const { service, images, row } = make();
    await service.save('org1', 'u1', withCover, NOW);
    await service.runDue(at('2026-12-10'));
    expect(images.generate).toHaveBeenCalledWith('org1', 'c1', 'u1');
    expect(row().items[0]).toMatchObject({ status: 'done', cover: true, coverAdded: true });
  });

  it('keeps the article when the picture fails, tries twice, and says why', async () => {
    const { service, images, row } = make();
    images.generate.mockRejectedValue(new Error('Daily image limit reached'));
    await service.save('org1', 'u1', withCover, NOW);
    await service.runDue(at('2026-12-10'));
    expect(images.generate).toHaveBeenCalledTimes(2);
    expect(row().items[0]).toMatchObject({
      status: 'done',
      contentId: 'c1',
      coverAdded: false,
      coverError: 'Daily image limit reached',
    });
    expect(row().lastError).toContain('Daily image limit reached');
  });

  it('does not publish an article whose picture is missing: it waits for a person', async () => {
    const { service, images, approvals, row } = make();
    images.generate.mockRejectedValue(new Error('provider down'));
    await service.save(
      'org1',
      'u1',
      { ...withCover, items: [{ ...withCover.items[0], autoApprove: true }] },
      NOW,
    );
    await service.runDue(at('2026-12-10'));
    expect(approvals.approve).not.toHaveBeenCalled();
    expect(row().items[0]).toMatchObject({ approval: 'held', coverAdded: false });
  });

  it('draws a picture by default: a row saved before the setting existed still gets one', async () => {
    const { service, images, row } = make();
    await service.save('org1', 'u1', withCover, NOW);
    await service.runDue(at('2026-12-10'));
    await service.runDue(at('2026-12-11'));
    expect(images.generate).toHaveBeenCalledTimes(2);
    expect(row().items[1]).toMatchObject({ coverAdded: true });
  });

  it('never draws a picture for a row that turned it off', async () => {
    const { service, images } = make();
    await service.save(
      'org1',
      'u1',
      { ...withCover, items: [{ ...withCover.items[0], cover: false }] },
      NOW,
    );
    await service.runDue(at('2026-12-10'));
    expect(images.generate).not.toHaveBeenCalled();
  });

  it('gives a waiting article its missing picture on the next run, and leaves it for a person to approve', async () => {
    const { service, images, approvals, row } = make();
    images.generate.mockRejectedValueOnce(new Error('x')).mockRejectedValueOnce(new Error('x'));
    await service.save('org1', 'u1', withCover, NOW);
    await service.runDue(at('2026-12-10'));
    expect(row().items[0]).toMatchObject({ coverAdded: false });
    await service.runDue(at('2026-12-11'));
    expect(images.generate).toHaveBeenCalledWith('org1', 'c1', 'u1');
    expect(row().items[0]).toMatchObject({ coverAdded: true });
    expect(row().items[0].coverError).toBeUndefined();
    expect(approvals.approve).not.toHaveBeenCalled();
  });

  it('draws the picture before the approval, so what is published has it', async () => {
    const { service, images, approvals } = make();
    const order: string[] = [];
    images.generate.mockImplementation(async () => (order.push('image'), {}));
    approvals.approve.mockImplementation(async () => (order.push('approve'), {}));
    await service.save(
      'org1',
      'u1',
      { ...withCover, items: [{ ...withCover.items[0], autoApprove: true }] },
      NOW,
    );
    await service.runDue(at('2026-12-10'));
    expect(order).toEqual(['image', 'approve']);
  });
});

describe('approving the posts of an approved article', () => {
  const run = async (autoApprove: boolean, over: (s: any) => void = () => {}) => {
    const made = make();
    made.studio.generate.mockImplementation(async (_o: string, _u: string, dto: any) => ({
      piece: { id: `id-${dto.kind}`, status: 'READY', warnings: [] },
      seoScore: 95,
      seoChecks: [{ id: 'word-count', ok: true }],
    }));
    over(made);
    await made.service.save(
      'org1',
      'u1',
      {
        ...input,
        items: [
          {
            title: 'Premier guide',
            instructions: '',
            autoApprove,
            social: ['FACEBOOK' as const, 'LINKEDIN' as const],
          },
        ],
      },
      NOW,
    );
    await made.service.runDue(NOW);
    return made;
  };

  it('approves each post once the article is approved, so the rules publish them', async () => {
    const { approvals, row } = await run(true);
    const ids = approvals.approve.mock.calls.map((c: any[]) => c[1]);
    expect(ids).toEqual(['id-ARTICLE', 'id-FACEBOOK', 'id-LINKEDIN']);
    expect(row().items[0].posts).toEqual([
      { kind: 'FACEBOOK', id: 'id-FACEBOOK', approval: 'approved' },
      { kind: 'LINKEDIN', id: 'id-LINKEDIN', approval: 'approved' },
    ]);
  });

  it('leaves the posts for a person when the article was not approved by itself', async () => {
    const { approvals } = await run(false);
    expect(approvals.approve).not.toHaveBeenCalled();
  });

  it('holds a post with a flagged claim, and keeps the others', async () => {
    const { approvals, row } = await run(true, ({ studio }) => {
      const base = studio.generate.getMockImplementation();
      studio.generate.mockImplementation(async (o: string, u: string, dto: any) => {
        const out = await base!(o, u, dto);
        if (dto.kind === 'FACEBOOK') out.piece.status = 'NEEDS_REVIEW';
        return out;
      });
    });
    expect(approvals.approve.mock.calls.map((c: any[]) => c[1])).toEqual([
      'id-ARTICLE',
      'id-LINKEDIN',
    ]);
    expect(row().items[0].posts.map((p: any) => p.approval)).toEqual(['held', 'approved']);
  });

  it('holds a post whose approval fails, without losing the article', async () => {
    const { row } = await run(true, ({ approvals }) => {
      approvals.approve.mockImplementation(async (_o: string, id: string) => {
        if (id === 'id-FACEBOOK') throw new Error('nope');
        return {};
      });
    });
    expect(row().items[0].status).toBe('done');
    expect(row().items[0].posts[0].approval).toBe('held');
  });
});

describe('a time of day for each article', () => {
  const timed = {
    sourceId: 's1',
    language: 'fr' as const,
    items: [
      { title: 'Premier guide', instructions: '', date: '2026-12-10', time: '09:30' },
      { title: 'Second guide', instructions: '', date: '2026-12-11', time: '18:00' },
      { title: 'Troisième guide', instructions: '', date: '2026-12-12' },
    ],
  };
  const utc = (s: string) => new Date(`${s}:00Z`);

  it('waits for the chosen time of the day, and the 06:00 default without one', async () => {
    const { service, studio, row } = make();
    await service.save('org1', 'u1', timed, NOW);
    expect(row().nextRunAt).toEqual(utc('2026-12-10T09:30'));
    await service.runDue(utc('2026-12-10T09:29'));
    expect(studio.generate).not.toHaveBeenCalled();
    await service.runDue(utc('2026-12-10T09:30'));
    expect(studio.generate).toHaveBeenCalledTimes(1);
    expect(row().nextRunAt).toEqual(utc('2026-12-11T18:00'));
    await service.runDue(utc('2026-12-11T18:00'));
    expect(row().nextRunAt).toEqual(utc('2026-12-12T06:00'));
  });

  it('still writes only one a day when the time is early', async () => {
    const { service, row } = make();
    const early = {
      ...timed,
      items: [
        { title: 'A', instructions: '', date: '2026-12-10', time: '22:00' },
        { title: 'B', instructions: '', date: '2026-12-10', time: '23:00' },
      ],
    };
    await service.save('org1', 'u1', early, NOW);
    await service.runDue(utc('2026-12-10T22:00'));
    expect(row().nextRunAt.getTime()).toBeGreaterThanOrEqual(utc('2026-12-11T00:00').getTime());
  });

  it('accepts only a real time of day', () => {
    const base = { sourceId: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b', language: 'fr' };
    const row = { title: 'Guide', date: '2026-12-10' };
    const parse = (time: string) => planInput.parse({ ...base, items: [{ ...row, time }] });
    expect(parse('09:30').items[0].time).toBe('09:30');
    for (const bad of ['25:00', '9:30', '09:60', 'noon']) expect(() => parse(bad)).toThrow();
  });
});

describe('writing the next article right now', () => {
  const dated = {
    sourceId: 's1',
    language: 'fr' as const,
    items: [
      { title: 'Premier guide', instructions: '', date: '2026-12-20' },
      { title: 'Second guide', instructions: '', date: '2026-12-21' },
      { title: 'Troisième guide', instructions: '', date: '2026-12-22' },
    ],
  };

  it('writes the next article now instead of waiting for its day, and the one after still waits', async () => {
    const { service, studio, row } = make();
    await service.save('org1', 'u1', dated, NOW);
    expect(row().nextRunAt.getTime()).toBeGreaterThan(NOW.getTime());
    const run = await service.runNow('org1', NOW);
    await run.finished;
    expect(studio.generate).toHaveBeenCalledTimes(1);
    expect(studio.generate.mock.calls[0][2].options.primaryKeyword).toBe('Premier guide');
    expect(row().items.map((i: any) => i.status)).toEqual(['done', 'pending', 'pending']);
    // Never two on the same day: the next one waits for tomorrow at the earliest.
    expect(row().nextRunAt.getTime()).toBeGreaterThanOrEqual(days(1).getTime() - 4 * 3_600_000);
  });

  it('does not write twice when asked twice at the same moment', async () => {
    const { service, studio } = make();
    await service.save('org1', 'u1', dated, NOW);
    const first = await service.runNow('org1', NOW);
    await expect(service.runNow('org1', NOW)).rejects.toThrow('already');
    await first.finished;
    expect(studio.generate).toHaveBeenCalledTimes(1);
  });

  it('says so when there is no plan, it is stopped, or nothing is left', async () => {
    const { service } = make();
    await expect(service.runNow('org1', NOW)).rejects.toThrow('Not found');
    await service.save('org1', 'u1', dated, NOW);
    await service.setEnabled('org1', false);
    await expect(service.runNow('org1', NOW)).rejects.toThrow('stopped');
  });

  it('keeps the article, and the plan, when the writing fails', async () => {
    const { service, studio, row } = make();
    studio.generate.mockRejectedValue(new Error('Daily limit reached'));
    await service.save('org1', 'u1', dated, NOW);
    const run = await service.runNow('org1', NOW);
    await run.finished;
    expect(row().lastError).toBe('Daily limit reached');
    expect(row().items[0].status).toBe('pending');
    expect(row().enabled).toBe(true);
  });
});
