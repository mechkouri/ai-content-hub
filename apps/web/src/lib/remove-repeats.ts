/** Drops sentences that say almost the same thing as an earlier one, keeping the first time it is said. */
interface Article {
  introduction: string;
  sections: { heading: string; body: string; subsections?: { heading: string; body: string }[] }[];
  conclusion: string;
  faq: { question: string; answer: string }[];
}

const wordSet = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3),
  );

const similar = (a: Set<string>, b: Set<string>) => {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / (a.size + b.size - shared) >= 0.6;
};

/** Lists, tables, quotes, headings and pictures are left alone: cutting a line there would break them. */
const plainParagraph = (p: string) => !/^\s*(?:[-*+>|#]|\d+[.)]\s|!\[)/.test(p);

export function removeRepeats<T extends Article>(article: T): { article: T; removed: number } {
  const seen: Set<string>[] = [];
  let removed = 0;

  /** A part of the article that would end up empty keeps its text, and its sentences are not counted. */
  const clean = (text: string): string => {
    const before = removed;
    const set = seen.length;
    const out = cut(text);
    if (out.trim() || !text.trim()) return out;
    removed = before;
    seen.length = set;
    return text;
  };

  const cut = (text: string): string =>
    text
      .split(/\n{2,}/)
      .map((para) => {
        if (!plainParagraph(para)) return para;
        // sentences keep their own ending, so what is left reads as before
        const parts = para.match(/[^.!?؟…]+(?:[.!?؟…]+|$)\s*/gu) ?? [para];
        const kept = parts.filter((part) => {
          const set = wordSet(part);
          if (set.size < 5) return true;
          if (seen.some((s) => similar(set, s))) {
            removed++;
            return false;
          }
          seen.push(set);
          return true;
        });
        return kept.join('').trim();
      })
      .filter((p) => p.trim())
      .join('\n\n');

  // The order below is the order people read: introduction, sections, conclusion, then the FAQ.
  const next = {
    ...article,
    introduction: clean(article.introduction),
    sections: article.sections.map((s) => ({
      ...s,
      body: clean(s.body),
      ...(s.subsections
        ? { subsections: s.subsections.map((x) => ({ ...x, body: clean(x.body) })) }
        : {}),
    })),
    conclusion: clean(article.conclusion),
    faq: article.faq.map((f) => ({ ...f, answer: clean(f.answer) })),
  };
  return { article: next, removed };
}
