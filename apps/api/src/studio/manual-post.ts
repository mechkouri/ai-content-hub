import { Kind } from './content-schemas';

export const SOCIAL_KINDS = ['INSTAGRAM', 'FACEBOOK', 'LINKEDIN'] as const;
export type SocialKind = (typeof SOCIAL_KINDS)[number];

const LIMIT: Record<SocialKind, number> = { INSTAGRAM: 2200, FACEBOOK: 2500, LINKEDIN: 3000 };

/** The longest text a network post of this kind can hold. */
export const postLimit = (kind: SocialKind) => LIMIT[kind];

/** A short description of the picture for screen readers: the text given, or the first line of the post. */
export function altFrom(text: string, alt?: string): string {
  const a = (alt ?? '').trim() || text.trim().split('\n')[0].trim();
  return a.length > 200 ? `${a.slice(0, 199)}…` : a;
}

/**
 * The saved content of a post a person writes by hand (for instance next to a design), in the same shape as
 * a generated one so it is edited, checked, approved and published the same way. No call to action or hashtags
 * are invented: the text is exactly what the person wrote.
 */
export function manualPostContent(kind: SocialKind, text: string, alt?: string) {
  const body = text.trim().slice(0, LIMIT[kind]);
  const altText = altFrom(body, alt);
  if (kind === 'INSTAGRAM') {
    return {
      caption: body,
      carousel: [],
      hashtags: [],
      cta: '',
      imageBrief: altText || 'Picture',
      altText: altText || 'Picture',
    };
  }
  if (kind === 'FACEBOOK') return { postText: body, cta: '', link: null, images: [], hashtags: [] };
  return { postText: body, cta: '', imageMode: 'image' as const, images: [], hashtags: [] };
}

export const isSocialKind = (k: Kind): k is SocialKind => k !== 'ARTICLE';
