/** Deleting several drafts in one go: what may be offered, and removing them one after the other. */
interface Piece {
  scheduledFor: string | null;
  postedAt?: string | null;
}

/** A scheduled or already posted piece is left alone: it is on a calendar or live somewhere. */
export function deletable<T extends Piece>(list: T[]): T[] {
  return list.filter((p) => !p.scheduledFor && !p.postedAt);
}

/** One at a time (the server is kind to few requests); one refusal does not stop the others. */
export async function removeAll(
  ids: string[],
  remove: (id: string) => Promise<unknown>,
): Promise<{ removed: string[]; failed: string[] }> {
  const removed: string[] = [];
  const failed: string[] = [];
  for (const id of ids) {
    try {
      await remove(id);
      removed.push(id);
    } catch {
      failed.push(id);
    }
  }
  return { removed, failed };
}
