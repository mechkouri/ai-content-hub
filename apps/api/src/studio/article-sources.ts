import type { Language } from './content-schemas';

/**
 * Links to authoritative websites (regulators, laws, public agencies). The writer only proposes them; the server
 * checks each address over the web first and only the ones that really answer are put in the article.
 */
export interface SourceCandidate {
  name: string;
  url: string;
  /** The words of the article that name this source, used as the link text when they are there. */
  anchorText: string;
}

export const MAX_SOURCES = 5;

const LEARN_MORE: Record<Language, string> = {
  en: 'Learn more:',
  fr: 'Pour en savoir plus :',
  ar: 'للمزيد:',
};

/** The well-formed web addresses among what the writer proposed, without repeats, at most MAX_SOURCES. */
export function parseExternalLinks(raw: unknown): SourceCandidate[] {
  if (!Array.isArray(raw)) return [];
  const out: SourceCandidate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { name, url, anchorText } = item as Record<string, unknown>;
    if (typeof name !== 'string' || typeof url !== 'string' || !name.trim()) continue;
    let parsed: URL;
    try {
      parsed = new URL(url.trim());
    } catch {
      continue;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
    const address = parsed.toString();
    if (out.some((o) => o.url === address)) continue;
    out.push({
      name: name.trim().slice(0, 120),
      url: address,
      anchorText:
        typeof anchorText === 'string' && anchorText.trim() ? anchorText.trim() : name.trim(),
    });
    if (out.length === MAX_SOURCES) break;
  }
  return out;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// An existing link or picture, so a word inside it is never linked again.
const MARKDOWN_LINK = /!?\[[^\]\n]*\]\([^)\n]*\)/g;

/** Links the first mention of `anchor` that is not already inside a link. Returns null when there is none. */
export function linkMention(text: string, anchor: string, url: string): string | null {
  const spans: [number, number][] = [];
  for (const m of text.matchAll(MARKDOWN_LINK))
    spans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(anchor)}(?![\\p{L}\\p{N}])`, 'giu');
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (spans.some(([from, to]) => at >= from && at < to)) continue;
    // not inside an answer box line either: keep those as plain, quotable text
    const lineStart = text.lastIndexOf('\n', at) + 1;
    if (text.slice(lineStart, lineStart + 2) === '> ') continue;
    return `${text.slice(0, at)}[${m[0]}](${url})${text.slice(at + m[0].length)}`;
  }
  return null;
}

/** "Learn more: [name](url)." as its own paragraph, placed before a closing answer box when there is one. */
function addLine(body: string, line: string): string {
  const blocks = body.split(/\n{2,}/).filter((b) => b.trim());
  const last = blocks[blocks.length - 1];
  if (last && last.startsWith('> ')) blocks.splice(blocks.length - 1, 0, line);
  else blocks.push(line);
  return blocks.join('\n\n');
}

/**
 * Puts each verified source into the article: at most one per section, only inside section bodies (never the
 * introduction, the conclusion or the FAQ). The name is linked where the text already mentions it; otherwise a short
 * "learn more" line is added. The original article is not changed.
 */
export function insertExternalLinks<T extends { sections: { heading: string; body: string }[] }>(
  article: T,
  sources: SourceCandidate[],
  language: Language,
): T {
  const out = { ...article, sections: article.sections.map((s) => ({ ...s })) };
  const used = new Set<number>();
  const done = new Set<string>();
  for (const source of sources) {
    if (done.has(source.url)) continue;
    // Prefer a section that already mentions the source; otherwise the first section with no link yet.
    let target = -1;
    let linked: string | null = null;
    for (let i = 0; i < out.sections.length; i++) {
      if (used.has(i)) continue;
      const hit = linkMention(out.sections[i].body, source.anchorText, source.url);
      if (hit !== null) {
        target = i;
        linked = hit;
        break;
      }
    }
    if (target === -1) {
      target = out.sections.findIndex((_, i) => !used.has(i));
      if (target === -1) continue;
      linked = addLine(
        out.sections[target].body,
        `${LEARN_MORE[language]} [${source.name}](${source.url}).`,
      );
    }
    out.sections[target].body = linked as string;
    used.add(target);
    done.add(source.url);
  }
  return out;
}
