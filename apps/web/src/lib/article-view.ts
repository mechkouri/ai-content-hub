// How an article's text is shown on the final page: paragraphs, lists and pictures, with bold, italic and links
// inside. Pure code, so it is tested with the rest of the picture syntax.
import { parsePicture } from './article-images';

export type ViewBlock =
  | { type: 'p'; text: string }
  | { type: 'ul' | 'ol'; items: string[] }
  | { type: 'img'; assetId: string; alt: string; caption: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  /** An answer box: a short, complete answer a search assistant can quote. */
  | { type: 'quote'; text: string };

const SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

/** The id a section heading gets on a page, so the table of contents can link to it. */
export const headingId = (index: number) => `section-${index + 1}`;

/** The entries of a table of contents: every section, then the FAQ. Empty when there is nothing to list. */
export function tableOfContents(a: {
  sections: { heading: string }[];
  faq: unknown[];
}): { id: string; title: string }[] {
  return [
    ...a.sections.map((s, i) => ({ id: headingId(i), title: s.heading })),
    ...(a.faq.length ? [{ id: 'faq', title: 'FAQ' }] : []),
  ];
}

export type InlineToken =
  { type: 'text' | 'b' | 'i'; text: string } | { type: 'a'; text: string; href: string };

const BULLET = /^[-•]\s+(.+)$/;
const NUMBERED = /^\d{1,2}[.)]\s+(.+)$/;
const LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)<>"']{1,500})\)/g;
const EMPHASIS = /\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*|(?<![*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![*\w])/g;

/** Blank-line separated text becomes blocks; lines starting with "- " or "1. " become lists. */
export function viewBlocks(text: string): ViewBlock[] {
  const out: ViewBlock[] = [];
  for (const raw of (text ?? '').split(/\n{2,}/)) {
    const block = raw.trim();
    if (!block) continue;
    const pic = parsePicture(block);
    if (pic) {
      out.push({ type: 'img', ...pic });
      continue;
    }
    const rows = block.split('\n').map((l) => l.trim());
    if (rows.length >= 3 && rows.every((l) => l.startsWith('|')) && SEPARATOR.test(rows[1])) {
      const head = cells(rows[0]);
      out.push({
        type: 'table',
        head,
        rows: rows.slice(2).map((r) => head.map((_, i) => cells(r)[i] ?? '')),
      });
      continue;
    }
    if (rows.every((l) => /^>\s?/.test(l))) {
      out.push({
        type: 'quote',
        text: rows
          .map((l) => l.replace(/^>\s?/, ''))
          .filter(Boolean)
          .join('\n'),
      });
      continue;
    }
    let prose: string[] = [];
    let list: { type: 'ul' | 'ol'; items: string[] } | null = null;
    const flushProse = () => {
      if (prose.length) out.push({ type: 'p', text: prose.join('\n') });
      prose = [];
    };
    const flushList = () => {
      if (list) out.push(list);
      list = null;
    };
    for (const line of block.split('\n').map((l) => l.trim())) {
      const bullet = BULLET.exec(line);
      const item = bullet ?? NUMBERED.exec(line);
      if (!item) {
        flushList();
        if (line) prose.push(line);
        continue;
      }
      const type = bullet ? 'ul' : 'ol';
      if (list && list.type !== type) flushList();
      flushProse();
      list = list ?? { type, items: [] };
      list.items.push(item[1]);
    }
    flushList();
    flushProse();
  }
  return out;
}

function emphasis(text: string): InlineToken[] {
  const out: InlineToken[] = [];
  let last = 0;
  for (const m of text.matchAll(EMPHASIS)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ type: 'text', text: text.slice(last, at) });
    out.push({ type: m[1] !== undefined ? 'b' : 'i', text: m[1] ?? m[2] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

/** Bold, italic and web links (http and https only) as parts a page can show; everything else stays plain text. */
export function inlineTokens(text: string): InlineToken[] {
  const out: InlineToken[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const at = m.index ?? 0;
    out.push(...emphasis(text.slice(last, at)));
    out.push({ type: 'a', text: m[1], href: m[2] });
    last = at + m[0].length;
  }
  out.push(...emphasis(text.slice(last)));
  return out;
}
