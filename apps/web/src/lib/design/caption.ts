import type { Doc } from './doc';

/** A first draft of a post from the words on a design: top to bottom, one paragraph per text, no repeats. */
export function captionFromDoc(doc: Pick<Doc, 'elements'>): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  const texts = doc.elements
    .filter((e) => e.type === 'text')
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (const e of texts) {
    if (e.type !== 'text') continue;
    const text = e.text.replace(/\s+\n/g, '\n').trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    parts.push(text);
  }
  return parts.join('\n\n');
}
