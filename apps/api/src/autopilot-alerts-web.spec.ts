export {};

type Item = {
  title: string;
  date?: string;
  status: 'pending' | 'done' | 'failed';
  approval?: 'approved' | 'held';
  contentId?: string;
};
type Plan = { enabled: boolean; lastError: string | null; items: Item[] };
type Alert = { key: string; kind: string; title: string; detail?: string; contentId?: string };
const lib = require('../../web/src/lib/autopilot-alerts') as {
  autopilotAlerts: (
    plan: Plan | null,
    content: { id: string; approvalStatus: string }[],
    now: Date,
  ) => Alert[];
};

const NOW = new Date('2026-12-26T10:00:00Z');
const plan = (items: Item[], over: Partial<Plan> = {}): Plan => ({
  enabled: true,
  lastError: null,
  items,
  ...over,
});

describe('what the autopilot needs from the person', () => {
  it('says nothing when there is no plan or everything is fine', () => {
    expect(lib.autopilotAlerts(null, [], NOW)).toEqual([]);
    const fine = plan([
      { title: 'A', date: '2026-12-25', status: 'done', approval: 'approved', contentId: 'c1' },
      { title: 'B', date: '2026-12-27', status: 'pending' },
    ]);
    expect(lib.autopilotAlerts(fine, [{ id: 'c1', approvalStatus: 'APPROVED' }], NOW)).toEqual([]);
  });

  it('names an article held for review until a person approves it', () => {
    const held = plan([{ title: 'A', status: 'done', approval: 'held', contentId: 'c1' }]);
    const out = lib.autopilotAlerts(held, [{ id: 'c1', approvalStatus: 'DRAFT' }], NOW);
    expect(out).toEqual([expect.objectContaining({ kind: 'held', title: 'A', contentId: 'c1' })]);
    expect(lib.autopilotAlerts(held, [{ id: 'c1', approvalStatus: 'APPROVED' }], NOW)).toEqual([]);
    // A draft that was deleted needs nothing.
    expect(lib.autopilotAlerts(held, [], NOW)).toEqual([]);
  });

  it('names an article that could not be written after three tries', () => {
    const out = lib.autopilotAlerts(plan([{ title: 'A', status: 'failed' }]), [], NOW);
    expect(out).toEqual([expect.objectContaining({ kind: 'failed', title: 'A' })]);
  });

  it('shows the autopilot’s last error while articles are still waiting', () => {
    const waiting = plan([{ title: 'A', date: '2026-12-27', status: 'pending' }], {
      lastError: 'Daily limit reached',
    });
    expect(lib.autopilotAlerts(waiting, [], NOW)).toEqual([
      expect.objectContaining({ kind: 'error', detail: 'Daily limit reached' }),
    ]);
    const finished = plan([{ title: 'A', status: 'done', approval: 'approved' }], {
      lastError: 'old',
    });
    expect(lib.autopilotAlerts(finished, [], NOW)).toEqual([]);
  });

  it('warns when an enabled plan is a day or more behind', () => {
    const late = plan([{ title: 'A', date: '2026-12-24', status: 'pending' }]);
    expect(lib.autopilotAlerts(late, [], NOW)).toEqual([
      expect.objectContaining({ kind: 'late', title: 'A', detail: '2026-12-24' }),
    ]);
    const today = plan([{ title: 'A', date: '2026-12-26', status: 'pending' }]);
    expect(lib.autopilotAlerts(today, [], NOW)).toEqual([]);
    const stopped = plan([{ title: 'A', date: '2026-12-20', status: 'pending' }], {
      enabled: false,
    });
    expect(lib.autopilotAlerts(stopped, [], NOW)).toEqual([]);
  });

  it('gives each alert its own key', () => {
    const many = plan([
      { title: 'A', status: 'failed' },
      { title: 'B', status: 'failed' },
    ]);
    const keys = lib.autopilotAlerts(many, [], NOW).map((a) => a.key);
    expect(new Set(keys).size).toBe(2);
  });
});

describe('the autopilot summary for the dashboard', () => {
  const { autopilotSummary } = require('../../web/src/lib/autopilot-alerts') as {
    autopilotSummary: (plan: any, now: Date) => any;
  };
  const now = new Date('2026-12-26T10:00:00Z');
  const item = (title: string, date: string, over: object = {}) => ({
    title,
    date,
    status: 'pending',
    ...over,
  });

  it('is empty without a plan, or a plan with nothing in it', () => {
    expect(autopilotSummary(null, now)).toBeNull();
    expect(autopilotSummary({ enabled: false, lastError: null, items: [] }, now)).toBeNull();
  });

  it('names the next article and counts what was written, approved and held', () => {
    const out = autopilotSummary(
      {
        enabled: true,
        lastError: null,
        items: [
          item('A', '2026-12-24', { status: 'done', approval: 'approved' }),
          item('B', '2026-12-25', { status: 'done', approval: 'held' }),
          item('C', '2026-12-27'),
          item('D', '2026-12-26'),
        ],
      },
      now,
    );
    expect(out).toMatchObject({
      running: true,
      next: { title: 'D', date: '2026-12-26' },
      written: 2,
      approved: 1,
      held: 1,
      waiting: 2,
      lastTitle: 'B',
    });
  });

  it('says paused when stopped, and finished when nothing is left', () => {
    const done = [item('A', '2026-12-24', { status: 'done' })];
    expect(autopilotSummary({ enabled: false, lastError: null, items: done }, now)).toMatchObject({
      running: false,
      next: null,
      waiting: 0,
    });
    const stopped = [...done, item('B', '2026-12-30')];
    expect(autopilotSummary({ enabled: false, lastError: null, items: stopped }, now).running).toBe(
      false,
    );
  });

  it('does not count a failed article as waiting', () => {
    const out = autopilotSummary(
      { enabled: true, lastError: null, items: [item('A', '2026-12-24', { status: 'failed' })] },
      now,
    );
    expect(out.waiting).toBe(0);
    expect(out.failed).toBe(1);
  });
});
