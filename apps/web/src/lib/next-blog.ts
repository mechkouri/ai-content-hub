/** The blog to write next: the most important idea that is not written yet and not already covered. */
export function nextBlog<T extends { priority: number; covered: boolean }>(
  articles: T[],
  written: (article: T) => unknown,
): T | null {
  let best: T | null = null;
  for (const a of articles) {
    if (a.covered || written(a)) continue;
    if (!best || a.priority < best.priority) best = a;
  }
  return best;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The plan with the new ideas added at the end, leaving out any whose title is already there. */
export function addIdeas<T extends { title: string }>(
  articles: T[],
  ideas: T[],
): { articles: T[]; added: number } {
  const out = [...articles];
  for (const idea of ideas) if (!out.some((a) => same(a.title, idea.title))) out.push(idea);
  return { articles: out, added: out.length - articles.length };
}
