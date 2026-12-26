/** What the blog autopilot needs from a person: shown in the dashboard's "needs attention" list. */
export interface AutopilotPlan {
  enabled: boolean;
  lastError: string | null;
  items: {
    title: string;
    date?: string;
    status: 'pending' | 'done' | 'failed';
    approval?: 'approved' | 'held';
    contentId?: string;
  }[];
}

export interface AutopilotAlert {
  key: string;
  kind: 'held' | 'failed' | 'error' | 'late';
  title: string;
  detail?: string;
  contentId?: string;
}

export function autopilotAlerts(
  plan: AutopilotPlan | null,
  content: { id: string; approvalStatus: string }[],
  now: Date,
): AutopilotAlert[] {
  if (!plan) return [];
  const out: AutopilotAlert[] = [];
  const byId = new Map(content.map((c) => [c.id, c.approvalStatus]));
  const today = now.toISOString().slice(0, 10);

  plan.items.forEach((item, i) => {
    if (item.status === 'failed') {
      out.push({ key: `ap-failed-${i}`, kind: 'failed', title: item.title });
    } else if (item.approval === 'held' && item.contentId) {
      // Gone from the list (deleted) or approved by a person since: nothing is waiting.
      const state = byId.get(item.contentId);
      if (state && state !== 'APPROVED') {
        out.push({
          key: `ap-held-${i}`,
          kind: 'held',
          title: item.title,
          contentId: item.contentId,
        });
      }
    }
  });

  const pending = plan.items.filter((i) => i.status === 'pending');
  if (plan.lastError && pending.length) {
    out.push({
      key: 'ap-error',
      kind: 'error',
      title: pending[0].title,
      detail: plan.lastError,
    });
  }
  const behind = pending.find((i) => i.date && i.date < today);
  if (plan.enabled && behind) {
    out.push({ key: 'ap-late', kind: 'late', title: behind.title, detail: behind.date });
  }
  return out;
}

export interface AutopilotSummary {
  running: boolean;
  /** The next article to be written, by date. */
  next: { title: string; date?: string } | null;
  written: number;
  approved: number;
  held: number;
  failed: number;
  waiting: number;
  /** The article written last. */
  lastTitle: string | null;
}

/** The blog autopilot at a glance, for the dashboard. Nothing without a plan. */
export function autopilotSummary(plan: AutopilotPlan | null, _now: Date): AutopilotSummary | null {
  if (!plan || plan.items.length === 0) return null;
  const done = plan.items.filter((i) => i.status === 'done');
  const pending = plan.items
    .filter((i) => i.status === 'pending')
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  const lastDone = [...done].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0];
  return {
    running: plan.enabled && pending.length > 0,
    next: plan.enabled && pending[0] ? { title: pending[0].title, date: pending[0].date } : null,
    written: done.length,
    approved: done.filter((i) => i.approval === 'approved').length,
    held: done.filter((i) => i.approval === 'held').length,
    failed: plan.items.filter((i) => i.status === 'failed').length,
    waiting: pending.length,
    lastTitle: lastDone?.title ?? null,
  };
}
