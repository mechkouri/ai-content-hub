/** The lowest SEO score (of 100) an article may have to be approved without a person looking at it. */
export const MIN_AUTO_SCORE = 80;

interface Written {
  piece?: { status?: string; warnings?: unknown };
  seoScore?: number;
  seoChecks?: { id: string; ok: boolean }[];
}

/**
 * The automatic check before an article is approved for publishing without a person reading it first. It is
 * strict on purpose: anything it cannot read, and anything the facts check flagged, is held for a person.
 */
export function approvalGate(written: Written | null | undefined): { ok: boolean } {
  if (!written?.piece || typeof written.seoScore !== 'number' || !Array.isArray(written.seoChecks))
    return { ok: false };
  const flagged =
    written.piece.status === 'NEEDS_REVIEW' ||
    (Array.isArray(written.piece.warnings) && written.piece.warnings.length > 0);
  const tooShort = written.seoChecks.some((c) => c.id === 'word-count' && !c.ok);
  return { ok: !flagged && !tooShort && written.seoScore >= MIN_AUTO_SCORE };
}
