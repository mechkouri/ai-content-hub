import { hasBlanks } from './business-ideas';

export type CreateMode = 'write' | 'file' | 'saved';

export const TEXT_MIN = 20;

/** The whole box is one web address, so we read the page instead of the words. */
export const isLink = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

/** The first thing still needed before drafts can be made, or null when everything is there. */
export function whatIsMissing(s: {
  mode: CreateMode;
  text: string;
  hasFile: boolean;
  sourceId: string;
  /** Confirmed details of the saved document; null while they are still loading. */
  confirmed: number | null;
  kinds: number;
}): 'text' | 'blanks' | 'file' | 'source' | 'facts' | 'kind' | null {
  if (s.mode === 'write') {
    const value = s.text.trim();
    if (!isLink(value) && value.length < TEXT_MIN) return 'text';
    if (hasBlanks(value)) return 'blanks';
  }
  if (s.mode === 'file' && !s.hasFile) return 'file';
  if (s.mode === 'saved') {
    if (!s.sourceId) return 'source';
    if (s.confirmed === 0) return 'facts';
  }
  return s.kinds === 0 ? 'kind' : null;
}

/** The language asked for in the address, when it is one the drafts can be written in. */
export const linkLanguage = (value: string | null) =>
  value === 'fr' || value === 'ar' || value === 'en' ? value : '';

/**
 * Written from a saved document, the planned title only reaches the AI through the instructions. Figures are
 * removed, because instructions count as confirmed when the article is checked, and the AI wrote the title.
 */
export function topicInstructions(topic: string, instructions: string, fromDocument: boolean) {
  if (!fromDocument) return instructions;
  const title = topic
    .replace(/\p{Nd}+/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${title}. ${instructions}`.trim().slice(0, 500);
}

export interface DraftSettings {
  /** Empty means the same language as the text. */
  language: string;
  style: string;
  tone: string;
  length: string;
  audience: string;
  keyword: string;
  instructions: string;
}

export const DEFAULT_SETTINGS: DraftSettings = {
  language: '',
  style: 'informative',
  tone: 'professional',
  length: 'medium',
  audience: '',
  keyword: '',
  instructions: '',
};

export function draftOptions(
  kind: string,
  s: DraftSettings,
  brief?: {
    title: string;
    metaDescription: string;
    relatedKeywords: string[];
    outline: { level: 2 | 3; heading: string }[];
  } | null,
): Record<string, unknown> {
  const audience = s.audience.trim();
  const keyword = s.keyword.trim();
  const instructions = s.instructions.trim();
  return {
    style: s.style,
    tone: s.tone,
    length: s.length,
    ...(s.language ? { language: s.language } : {}),
    ...(audience ? { audience } : {}),
    ...(kind === 'ARTICLE' && keyword ? { primaryKeyword: keyword } : {}),
    ...(instructions ? { instructions } : {}),
    ...(kind === 'ARTICLE' && brief
      ? {
          seoTitle: brief.title.slice(0, 90),
          metaDescription: brief.metaDescription.slice(0, 200),
          relatedKeywords: brief.relatedKeywords.slice(0, 8),
          outline: brief.outline.slice(0, 24),
        }
      : {}),
  };
}

/** A list row shows one label: where it is in approval once it entered it, otherwise the draft state. */
export const pieceBadge = (p: { status: string; approvalStatus: string }) =>
  p.approvalStatus === 'DRAFT' ? ('status' as const) : ('approval' as const);

/**
 * The saved document to select. Only an empty choice, or one from the page address that no longer exists, is
 * replaced: a document saved a moment ago may not be in the list yet.
 */
export function pickSource(current: string, fromAddress: string, ids: string[]): string {
  const gone = current === fromAddress && !ids.includes(current);
  return !current || gone ? (ids[0] ?? current) : current;
}
