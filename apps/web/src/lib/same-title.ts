/** Two articles with one title compete for the same search, so the list points them out. */
interface Titled {
  id: string;
  kind: string;
  language: string;
  title: string;
}

const key = (title: string) =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function sameTitleIds(list: Titled[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const p of list) {
    const words = p.kind === 'ARTICLE' ? key(p.title) : '';
    if (!words) continue;
    const group = `${p.language}:${words}`;
    groups.set(group, [...(groups.get(group) ?? []), p.id]);
  }
  return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
}
