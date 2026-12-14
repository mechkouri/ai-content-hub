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

/** Where "Write this article" leads from the brief: the writer, told to use the prepared brief. */
export const writeBriefLink = (title: string, keyword: string) =>
  `/studio?${new URLSearchParams({ topic: title, keyword, brief: '1' }).toString()}`;

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
const HANDOFF = 'aich.briefHandoff';
const same = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

/** Keeps the brief for the writer (a browser tab's own storage: it is not sent anywhere). */
export function saveBriefHandoff(store: Store | null, keyword: string, brief: SeoBrief['brief']) {
  try {
    store?.setItem(HANDOFF, JSON.stringify({ keyword, brief }));
  } catch {
    /* without storage the writer simply starts without the brief */
  }
}

/** The brief saved for this keyword, or null. It is removed once read, so it is used for one article only. */
export function readBriefHandoff(store: Store | null, keyword: string): SeoBrief['brief'] | null {
  try {
    const raw = store?.getItem(HANDOFF);
    if (!raw) return null;
    store?.removeItem(HANDOFF);
    const saved = JSON.parse(raw);
    const b = saved?.brief;
    const valid =
      typeof saved?.keyword === 'string' &&
      same(saved.keyword, keyword) &&
      typeof b?.title === 'string' &&
      typeof b?.metaDescription === 'string' &&
      Array.isArray(b?.relatedKeywords) &&
      Array.isArray(b?.outline);
    return valid ? b : null;
  } catch {
    return null;
  }
}
