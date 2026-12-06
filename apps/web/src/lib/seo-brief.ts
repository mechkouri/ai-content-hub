export interface BriefCheck {
  id: string;
  ok: boolean;
  soft?: boolean;
  message: string;
}

export interface SeoBrief {
  keyword: string;
  brief: {
    title: string;
    metaDescription: string;
    relatedKeywords: string[];
    outline: { level: 2 | 3; heading: string }[];
  };
  checks: BriefCheck[];
  problems: string[];
  competitor: { url: string; title: string; summary: string; outline: string[] } | null;
  competitorError: string | null;
}

/** The outline as plain lines, one heading each, sub-sections indented. */
export const outlineText = (outline: SeoBrief['brief']['outline']) =>
  outline.map((h) => `${h.level === 3 ? '  ' : ''}H${h.level}: ${h.heading}`).join('\n');

/** The whole brief as text to paste into a document or a message. */
export function briefToText(
  b: SeoBrief['brief'],
  keyword: string,
  labels: {
    keyword: string;
    title: string;
    description: string;
    related: string;
    outline: string;
  },
): string {
  return [
    `${labels.keyword}: ${keyword}`,
    `${labels.title}: ${b.title}`,
    `${labels.description}: ${b.metaDescription}`,
    `${labels.related}: ${b.relatedKeywords.join(', ')}`,
    '',
    `${labels.outline}:`,
    outlineText(b.outline),
  ].join('\n');
}

/** Where "Prepare an article" leads, with the keyword already typed in. */
export const briefLink = (keyword: string) =>
  `/seo/brief?${new URLSearchParams({ keyword: keyword.slice(0, 80) }).toString()}`;
