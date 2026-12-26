export {};

type Idea = {
  title: string;
  keyword: string;
  why: string;
  outline: string[];
  priority: number;
  covered: boolean;
};
const lib = require('../../web/src/lib/blog-automation') as {
  planRows: (
    ideas: Idea[],
    opts: {
      start: string;
      everyDays: number;
      autoApprove: boolean;
      cover?: boolean;
      social?: string[];
      written: (i: Idea) => unknown;
      max?: number;
    },
  ) => {
    title: string;
    instructions: string;
    keyword: string;
    date: string;
    autoApprove?: boolean;
    cover?: boolean;
  }[];
  tomorrow: (now: Date) => string;
};

const idea = (title: string, over: Partial<Idea> = {}): Idea => ({
  title,
  keyword: `${title} mot`,
  why: 'Parce que les clients cherchent cela.',
  outline: ['Premier point', 'Second point'],
  priority: 2,
  covered: false,
  ...over,
});

describe('turning the blog plan into a schedule', () => {
  const opts = { start: '2026-12-25', everyDays: 1, autoApprove: false, written: () => undefined };

  it('leaves out ideas already written or covered, and orders by priority', () => {
    const rows = lib.planRows(
      [
        idea('Trois', { priority: 3 }),
        idea('Un', { priority: 1 }),
        idea('Fait'),
        idea('Couvert', { covered: true }),
      ],
      { ...opts, written: (i) => (i.title === 'Fait' ? { id: 1 } : undefined) },
    );
    expect(rows.map((r) => r.title)).toEqual(['Un', 'Trois']);
  });

  it('puts one article on each day of the interval, starting on the chosen day', () => {
    const list = [idea('A'), idea('B'), idea('C')];
    expect(lib.planRows(list, opts).map((r) => r.date)).toEqual([
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
    expect(lib.planRows(list, { ...opts, everyDays: 3 }).map((r) => r.date)).toEqual([
      '2026-12-25',
      '2026-12-28',
      '2026-12-31',
    ]);
    expect(
      lib
        .planRows([idea('A'), idea('B')], { ...opts, start: '2026-12-30', everyDays: 7 })
        .map((r) => r.date),
    ).toEqual(['2026-12-30', '2027-01-06']);
  });

  it('gives each row its keyword, short instructions from the outline, and the approval setting', () => {
    const [row] = lib.planRows([idea('A', { outline: Array(40).fill('Un long point de plan') })], {
      ...opts,
      autoApprove: true,
    });
    expect(row.keyword).toBe('A mot');
    expect(row.instructions.length).toBeLessThanOrEqual(500);
    expect(row.instructions).toContain('Premier'.slice(0, 0) + 'Un long point');
    expect(row.autoApprove).toBe(true);
    expect(lib.planRows([idea('A')], opts)[0].autoApprove).toBeUndefined();
  });

  it('asks for a cover picture only when chosen', () => {
    expect(lib.planRows([idea('A')], { ...opts, cover: true })[0].cover).toBe(true);
    expect(lib.planRows([idea('A')], opts)[0].cover).toBeUndefined();
  });

  it('adds the chosen social posts to every row, and nothing when none is chosen', () => {
    const rows = lib.planRows([idea('A'), idea('B')], {
      ...opts,
      social: ['FACEBOOK', 'LINKEDIN'],
    });
    expect(rows.map((r: any) => r.social)).toEqual([
      ['FACEBOOK', 'LINKEDIN'],
      ['FACEBOOK', 'LINKEDIN'],
    ]);
    expect(lib.planRows([idea('A')], opts)[0]).not.toHaveProperty('social');
    expect(lib.planRows([idea('A')], { ...opts, social: [] })[0]).not.toHaveProperty('social');
  });

  it('never makes more rows than a plan can hold', () => {
    const many = Array.from({ length: 80 }, (_, i) => idea(`Sujet ${i}`));
    expect(lib.planRows(many, opts)).toHaveLength(60);
    expect(lib.planRows(many, { ...opts, max: 5 })).toHaveLength(5);
  });

  it('starts tomorrow, by the clock in UTC', () => {
    expect(lib.tomorrow(new Date('2026-12-24T23:30:00Z'))).toBe('2026-12-25');
    expect(lib.tomorrow(new Date('2026-12-31T10:00:00Z'))).toBe('2027-01-01');
  });
});
