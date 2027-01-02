/** Fields a reader never reads as body text, or that are headings rather than sentences. */
const SKIPPED = new Set([
  'slug',
  'seoTitle',
  'metaDescription',
  'url',
  'imageAlt',
  'imageAltText',
  'altText',
  'hashtags',
  'schemaType',
  'structuredData',
  'keyword',
  'externalLinks',
  'featuredImageBrief',
  'internalLinkSuggestions',
  'h1',
  'heading',
]);

/** A sentence longer than this many words is hard to follow. */
export const LONG_SENTENCE = 25;
/** A paragraph longer than this many words is a wall of text. */
export const LONG_PARAGRAPH = 120;

export interface ReadabilityIssue {
  code: 'longSentences' | 'longParagraphs';
  n: number;
}
export interface Readability {
  words: number;
  sentences: number;
  avgSentence: number;
  /** 0–100, higher is easier to read. 0 when there is no text. */
  score: number;
  issues: ReadabilityIssue[];
}

function strings(content: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) if (!SKIPPED.has(k)) walk(x);
  };
  walk(content);
  return out;
}

const countWords = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;

/** Sentence length and paragraph size of an article or post. No AI: works the same in every language. */
export function readabilityOf(content: unknown): Readability {
  const lengths: number[] = [];
  let longParagraphs = 0;
  for (const text of strings(content)) {
    for (const paragraph of text.split(/\n\s*\n/)) {
      const n = countWords(paragraph);
      if (n > LONG_PARAGRAPH) longParagraphs++;
      for (const s of paragraph.split(/[.!?؟…]+(?:\s+|$)/)) {
        const w = countWords(s);
        if (w > 0) lengths.push(w);
      }
    }
  }
  const words = lengths.reduce((a, b) => a + b, 0);
  const sentences = lengths.length;
  if (!sentences) return { words: 0, sentences: 0, avgSentence: 0, score: 0, issues: [] };
  const longSentences = lengths.filter((n) => n > LONG_SENTENCE).length;
  const share = longSentences / sentences;
  const avgSentence = Math.round((words / sentences) * 10) / 10;
  const issues: ReadabilityIssue[] = [];
  if (share >= 0.2) issues.push({ code: 'longSentences', n: longSentences });
  if (longParagraphs) issues.push({ code: 'longParagraphs', n: longParagraphs });
  const penalty =
    Math.round(share * 100) + Math.max(0, avgSentence - 20) * 2 + Math.min(30, longParagraphs * 10);
  return {
    words,
    sentences,
    avgSentence,
    score: Math.max(0, Math.min(100, Math.round(100 - penalty))),
    issues,
  };
}
