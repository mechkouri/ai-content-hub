/** Adding ideas to the blog plan. */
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
