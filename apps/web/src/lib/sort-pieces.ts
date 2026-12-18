/** The ways the content list can be ordered; the server already sends it newest first. */
export const SORT_MODES = ['newest', 'oldest', 'title', 'scheduled'] as const;
export type SortMode = (typeof SORT_MODES)[number];

interface Piece {
  title: string;
  createdAt: string;
  scheduledFor: string | null;
}

const key = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** A sorted copy. An unknown choice leaves the order as it is. */
export function sortPieces<T extends Piece>(list: T[], mode: string): T[] {
  const copy = [...list];
  switch (mode) {
    case 'newest':
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'oldest':
      return copy.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    case 'title':
      return copy.sort((a, b) => key(a.title).localeCompare(key(b.title)));
    case 'scheduled':
      return copy.sort((a, b) =>
        a.scheduledFor && b.scheduledFor
          ? a.scheduledFor.localeCompare(b.scheduledFor)
          : a.scheduledFor
            ? -1
            : b.scheduledFor
              ? 1
              : 0,
      );
    default:
      return copy;
  }
}
