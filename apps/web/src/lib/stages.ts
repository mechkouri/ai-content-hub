/** Where a piece of content is on its way out, which is also what has to be done next. */
export const STAGES = ['draft', 'review', 'ready', 'scheduled', 'posted'] as const;
export type Stage = (typeof STAGES)[number];

interface Piece {
  approvalStatus: string;
  scheduledFor: string | null;
  postedAt?: string | null;
}

export function stageOf(p: Piece): Stage {
  if (p.approvalStatus === 'IN_REVIEW') return 'review';
  if (p.approvalStatus !== 'APPROVED') return 'draft';
  if (p.postedAt) return 'posted';
  return p.scheduledFor ? 'scheduled' : 'ready';
}

export function stageCounts(list: Piece[]) {
  return STAGES.map((s) => [s, list.filter((p) => stageOf(p) === s).length] as const).filter(
    ([, n]) => n > 0,
  );
}

/** The next unfinished piece after this one in the list, and how many others are still waiting. */
export function nextToFinish<T extends Piece & { id: string }>(list: T[], current: string) {
  const at = list.findIndex((p) => p.id === current);
  const rest = [...list.slice(at + 1), ...list.slice(0, Math.max(at, 0))].filter((p) => {
    const stage = stageOf(p);
    return p.id !== current && (stage === 'draft' || stage === 'review');
  });
  return rest.length ? { id: rest[0]!.id, left: rest.length } : null;
}
