/** When a person said they posted this text themselves; kept with the piece's options. */
export const postedAt = (options: unknown): string | null =>
  (options as { postedAt?: string } | null)?.postedAt ?? null;
