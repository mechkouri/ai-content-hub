import { stripInline } from '../common/inline';
import { parseExternalLinks } from './article-sources';
import { z } from 'zod';

export const LANGUAGES = ['fr', 'ar', 'en'] as const;
export const STYLES = [
  'informative',
  'journalistic',
  'storytelling',
  'promotional',
  'formal',
  'conversational',
] as const;
export const TONES = ['professional', 'friendly', 'inspiring', 'urgent', 'neutral'] as const;
export const LENGTHS = ['short', 'medium', 'long'] as const;
export const ANGLES = ['tip', 'question', 'myth', 'story', 'checklist', 'offer'] as const;
export const KINDS = ['ARTICLE', 'INSTAGRAM', 'FACEBOOK', 'LINKEDIN'] as const;
export type Kind = (typeof KINDS)[number];
export type Language = (typeof LANGUAGES)[number];

/** What the user can choose when generating content. */
export const optionsSchema = z.object({
  language: z.enum(LANGUAGES).optional(),
  style: z.enum(STYLES).default('informative'),
  tone: z.enum(TONES).default('professional'),
  audience: z.string().trim().max(150).optional(),
  length: z.enum(LENGTHS).default('medium'),
  primaryKeyword: z.string().trim().max(80).optional(),
  instructions: z.string().trim().max(500).optional(),
  // 'natural': written to read like a person, without the repeated summary blocks.
  voice: z.enum(['natural']).optional(),
  // A social post takes one angle, so several posts from one document do not repeat each other.
  angle: z.enum(ANGLES).optional(),
  // A prepared brief (see the SEO "Prepare an article" screen): the article follows it.
  seoTitle: z.string().trim().max(90).optional(),
  metaDescription: z.string().trim().max(200).optional(),
  relatedKeywords: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  outline: z
    .array(
      z.object({
        level: z.union([z.literal(2), z.literal(3)]),
        heading: z.string().trim().min(1).max(100),
      }),
    )
    .max(24)
    .optional(),
});
export type GenerationOptions = z.infer<typeof optionsSchema>;

/** Natural articles grow section by section, so they need more room than a structured one. */
export const MAX_SECTIONS = 16;

const str = (max: number) => z.string().trim().min(1).max(max);

/** Normalizes "hello world", "#Hello", "##hello" into "#helloworld" and validates the result. */
const hashtag = z
  .string()
  .transform(
    (h) =>
      `#${h
        .trim()
        .replace(/^#+/, '')
        .replace(/[\s#]+/g, '')}`,
  )
  .refine((h) => /^#[\p{L}\p{N}_]{2,40}$/u.test(h), 'Invalid hashtag');

const imageIdea = z.object({ brief: str(400), altText: str(200) });

// ---------- website article ----------
export const STRUCTURED_DATA_TYPES = [
  'Article',
  'NewsArticle',
  'Event',
  'FAQPage',
  'EducationalOccupationalProgram',
  'JobPosting',
  'Other',
] as const;

export const articleSchema = z.object({
  seoTitle: str(90),
  metaDescription: str(220),
  slug: z.string().trim().min(1).max(120),
  h1: str(160),
  excerpt: str(400),
  introduction: str(2500),
  sections: z
    .array(
      z.object({
        heading: str(160),
        body: str(4500),
        subsections: z
          .array(z.object({ heading: str(160), body: str(3500) }))
          .max(5)
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_SECTIONS),
  conclusion: str(2500),
  faq: z.array(z.object({ question: str(220), answer: str(900) })).max(8),
  internalLinkSuggestions: z
    .array(z.object({ anchorText: str(100), suggestedTopic: str(200) }))
    .max(6),
  featuredImageBrief: str(500),
  imageAltText: str(220),
  // Authority websites the writer proposes. They are checked over the web and put into the text when the article is
  // written, then this field is dropped: it is never stored.
  externalLinks: z.preprocess(
    (v) => {
      const links = parseExternalLinks(v);
      return links.length ? links : undefined;
    },
    z
      .array(z.object({ name: z.string(), url: z.string(), anchorText: z.string() }))
      .max(5)
      .optional(),
  ),
  // Links to the website's own pages, chosen by the writer. Used when the article is written, never stored.
  internalLinks: z.preprocess(
    (v) => (Array.isArray(v) && v.length ? v.slice(0, 10) : undefined),
    z.array(z.unknown()).optional(),
  ),
  structuredData: z.object({
    type: z.enum(STRUCTURED_DATA_TYPES).catch('Article'),
    notes: z.string().trim().max(500).optional(),
  }),
});
export type ArticleContent = z.infer<typeof articleSchema>;

// ---------- Instagram ----------
export const instagramSchema = z.object({
  caption: str(2200),
  carousel: z.array(z.object({ headline: str(90), body: str(260) })).max(10),
  hashtags: z.array(hashtag).max(15),
  cta: z.string().trim().max(180),
  imageBrief: str(500),
  altText: str(220),
});
export type InstagramContent = z.infer<typeof instagramSchema>;

// ---------- Facebook ----------
export const facebookSchema = z.object({
  postText: str(2500),
  cta: z.string().trim().max(180),
  /** An official link, copied from the verified facts (checked by the guard). */
  link: z.string().trim().max(500).nullable().optional(),
  images: z.array(imageIdea).max(10),
  hashtags: z.array(hashtag).max(5),
});
export type FacebookContent = z.infer<typeof facebookSchema>;

// ---------- LinkedIn ----------
export const linkedinSchema = z.object({
  postText: str(3000),
  cta: z.string().trim().max(180),
  imageMode: z.enum(['text', 'image', 'multi_image']).catch('text'),
  images: z.array(imageIdea).max(9),
  hashtags: z.array(hashtag).max(5),
});
export type LinkedinContent = z.infer<typeof linkedinSchema>;

const schemas = {
  ARTICLE: articleSchema,
  INSTAGRAM: instagramSchema,
  FACEBOOK: facebookSchema,
  LINKEDIN: linkedinSchema,
} as const;

export const schemaFor = (kind: Kind) => schemas[kind];

/** Wrapper the model must return: which numbered facts it used, plus the content itself. */
export const generationEnvelope = <K extends Kind>(kind: K) =>
  z.preprocess(
    (value) => {
      // Some models return the content fields at the top level instead of inside "content": accept both.
      if (value && typeof value === 'object' && !Array.isArray(value) && !('content' in value)) {
        const { usedFacts, ...rest } = value as Record<string, unknown>;
        return { usedFacts, content: rest };
      }
      return value;
    },
    z.object({
      usedFacts: z.array(z.string().max(12)).max(80).optional().default([]),
      content: schemas[kind],
    }),
  );

// ---------- post-processing ----------

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

/** Slugs must be plain ASCII (also for Arabic articles). Falls back to the title or a generic slug. */
export function sanitizeSlug(slug: string, fallbackTitle: string, keyword?: string): string {
  const clean = slugify(slug) || slugify(fallbackTitle) || 'article';
  const kw = keyword ? slugify(keyword) : '';
  if (!kw || `-${clean}-`.includes(`-${kw}-`)) return clean;
  // The keyword was left out or garbled ("marrach"): put it first and keep the rest, within 75 characters.
  const used = new Set(kw.split('-'));
  // A cut or misspelled copy of a keyword word ('marrach' for 'marrakech') is dropped too.
  const garbled = (w: string) =>
    w.length >= 5 && [...used].some((k) => k.length >= 5 && k.slice(0, 4) === w.slice(0, 4));
  const rest = clean.split('-').filter((w) => !used.has(w) && !garbled(w));
  let out = kw;
  for (const w of rest) {
    if (out.length + 1 + w.length > 75) break;
    out += `-${w}`;
  }
  return out;
}

/** Keeps the image fields consistent with the chosen LinkedIn format. */
export function normalizeLinkedin(c: LinkedinContent): LinkedinContent {
  if (c.imageMode === 'text') return { ...c, images: [] };
  if (c.imageMode === 'image')
    return { ...c, images: c.images.slice(0, 1), imageMode: c.images.length ? 'image' : 'text' };
  return c.images.length >= 2 ? c : { ...c, imageMode: c.images.length === 1 ? 'image' : 'text' };
}

export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

/** Words in the readable body of an article (introduction, sections, conclusion, FAQ). */
export function articleWordCount(a: ArticleContent): number {
  const parts = [a.introduction, a.conclusion];
  for (const s of a.sections) {
    parts.push(s.body, ...(s.subsections ?? []).map((x) => x.body));
  }
  parts.push(...a.faq.map((f) => f.answer));
  return parts.reduce((n, p) => n + wordCount(stripInline(p)), 0);
}

export const ARTICLE_WORD_TARGET: Record<(typeof LENGTHS)[number], number> = {
  short: 350,
  medium: 700,
  long: 1200,
};

/** A natural article is still a full article: search engines and SEO plugins want real depth. */
const NATURAL_MIN_WORDS = 900;

export function articleTarget(o: { length: (typeof LENGTHS)[number]; voice?: 'natural' }) {
  const target = ARTICLE_WORD_TARGET[o.length];
  return o.voice === 'natural' ? Math.max(target, NATURAL_MIN_WORDS) : target;
}

export function titleOf(kind: Kind, content: any): string {
  const raw: string =
    kind === 'ARTICLE' ? content.h1 : kind === 'INSTAGRAM' ? content.caption : content.postText;
  const first = String(raw ?? '')
    .split('\n')[0]
    .trim();
  return first.length > 120 ? `${first.slice(0, 117)}…` : first || 'Untitled';
}
