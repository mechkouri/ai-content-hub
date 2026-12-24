/** The one-click improvements, in the order that suits them: clearer text first (links and tables are added to it), boxes last so they stay at the end of sections. */
export const IMPROVEMENTS = [
  { step: 'clearer', path: 'clearer' },
  { step: 'sitelinks', path: 'site-links' },
  { step: 'table', path: 'summary-table' },
  { step: 'boxes', path: 'answer-boxes' },
] as const;

export type Improvement = (typeof IMPROVEMENTS)[number]['step'];

export interface ImprovementResult {
  step: Improvement;
  added: number;
  error?: unknown;
}

/** Each step works on what the one before produced. One that fails does not stop the others. */
export async function improveAll<A>(
  article: A,
  call: (step: Improvement, article: A) => Promise<{ content: A; added: number }>,
): Promise<{ article: A; changed: boolean; results: ImprovementResult[] }> {
  let current = article;
  const results: ImprovementResult[] = [];
  for (const { step } of IMPROVEMENTS) {
    try {
      const r = await call(step, current);
      if (r.added) current = r.content;
      results.push({ step, added: r.added });
    } catch (error) {
      results.push({ step, added: 0, error });
    }
  }
  return { article: current, changed: results.some((r) => r.added > 0), results };
}
