/** Where a piece of content is on its way out, which is also what has to be done next. */
export const STAGES = ['draft', 'review', 'ready', 'scheduled'] as const;
export type Stage = (typeof STAGES)[number];

interface Piece {
  approvalStatus: string;
  scheduledFor: string | null;
}

export function stageOf(p: Piece): Stage {
  if (p.approvalStatus === 'IN_REVIEW') return 'review';
  if (p.approvalStatus !== 'APPROVED') return 'draft';
  return p.scheduledFor ? 'scheduled' : 'ready';
}

export function stageCounts(list: Piece[]) {
  return STAGES.map((s) => [s, list.filter((p) => stageOf(p) === s).length] as const).filter(
    ([, n]) => n > 0,
  );
}
