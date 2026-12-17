/** Which of the waiting pieces one person may approve in one go, and how. */
interface Piece {
  id: string;
  approvalStatus: string;
  status: string;
  warnings: unknown[];
}

export function approveSteps(role: string | null, piece: Piece): ('submit' | 'approve')[] {
  const manages = role === 'OWNER' || role === 'ADMIN';
  if (piece.approvalStatus === 'IN_REVIEW') {
    return manages || role === 'APPROVER' ? ['approve'] : [];
  }
  return manages && piece.approvalStatus === 'DRAFT' ? ['submit', 'approve'] : [];
}

const mustOpen = (p: Piece, held: Set<string>) =>
  p.status === 'NEEDS_REVIEW' || p.warnings.length > 0 || held.has(p.id);

/** What is not approved yet and has something a person must look at first. */
export function needsAttention<T extends Piece>(list: T[], held: Set<string>): T[] {
  return list.filter(
    (p) =>
      p.approvalStatus !== 'APPROVED' &&
      (p.approvalStatus === 'CHANGES_REQUESTED' || mustOpen(p, held)),
  );
}

/** Anything with a warning, sent back, or held for another reason is left to be opened. */
export function approvable<T extends Piece>(
  role: string | null,
  list: T[],
  held: Set<string>,
): T[] {
  return list.filter((p) => !mustOpen(p, held) && approveSteps(role, p).length > 0);
}
