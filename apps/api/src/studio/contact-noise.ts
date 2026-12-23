/**
 * Contact details, coordinates and time zones belong in the closing call to action and the FAQ. When a model
 * drops them into the introduction or a section, the text reads like a business card, so those sentences go.
 */
interface Article {
  introduction: string;
  sections: { heading: string; body: string; subsections?: { heading: string; body: string }[] }[];
  conclusion: string;
  faq: { question: string; answer: string }[];
}

const NOISE = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, // email address
  /\+\d[\d\s().-]{7,}\d/, // international phone number
  /\d+(?:[.,]\d+)?\s*°\s*[NSEOW]\b/, // coordinates
  /\b(?:GMT|UTC)\s*[+-]\s*\d/i, // time zone
];

const hasNoise = (sentence: string) => NOISE.some((re) => re.test(sentence));

/** Lists, tables, quotes, headings and pictures are left alone: cutting a line there would break them. */
const plainParagraph = (p: string) => !/^\s*(?:[-*+>|#]|\d+[.)]\s|!\[)/.test(p);

export function removeContactNoise<T extends Article>(article: T): { article: T; removed: number } {
  let removed = 0;

  const clean = (text: string): string => {
    let cut = 0;
    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => {
        if (!plainParagraph(p)) return p;
        const kept = p.split(/(?<=[.!?…])\s+/).filter((s) => !hasNoise(s));
        cut += p.split(/(?<=[.!?…])\s+/).length - kept.length;
        return kept.join(' ');
      })
      .filter((p) => p.trim());
    const out = paragraphs.join('\n\n');
    // A part that would end up empty keeps its text.
    if (!out.trim()) return text;
    removed += cut;
    return out;
  };

  const out = {
    ...article,
    introduction: clean(article.introduction),
    sections: article.sections.map((s) => ({
      ...s,
      body: clean(s.body),
      ...(s.subsections
        ? { subsections: s.subsections.map((x) => ({ ...x, body: clean(x.body) })) }
        : {}),
    })),
  };
  return { article: out, removed };
}
