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

/** Anything with a warning, sent back, or held for another reason is left to be opened. */
export function approvable<T extends Piece>(
  role: string | null,
  list: T[],
  held: Set<string>,
): T[] {
  return list.filter(
    (p) =>
      p.status !== 'NEEDS_REVIEW' &&
      !p.warnings.length &&
      !held.has(p.id) &&
      approveSteps(role, p).length > 0,
  );
}
