import { Doc, El, FORMATS, isRtl, makeImage, makeLogo, makeShape, makeText, TextEl } from './doc';
import { fitted } from './slide-parts';
import { buildPro } from './slides-pro';
import { buildWarm } from './slides-warm';

/** The pictures of an Instagram carousel: one editable design per slide. */
export interface Slide {
  headline: string;
  body: string;
}

export const MAX_SLIDES = 10;

/**
 * 'pro' is the tall editorial layout, 'warm' the tall terracotta one; 'photo' keeps one square picture with
 * the words over it.
 */
export type Theme = 'pro' | 'warm' | 'photo';
export const THEMES: Theme[] = ['pro', 'warm', 'photo'];

export function slidesOf(c: { carousel: Slide[]; caption: string; cta: string }): Slide[] {
  if (c.carousel?.length) return c.carousel.slice(0, MAX_SLIDES);
  const first = (c.caption ?? '').split('\n')[0].trim();
  return [{ headline: first.slice(0, 90), body: (c.cta ?? '').trim() }];
}

/**
 * The prompt for the picture behind the words. An AI cannot draw a real person's face, and a made-up face
 * under their name would mislead, so names and portraits are removed and only the setting is asked for.
 */
export function scenePrompt(brief: string): string {
  const theme = (brief ?? '')
    .split(/\s+/)
    // Capitalised words after the first one are mostly names of people and places.
    .filter((w, i) => i === 0 || !/^\p{Lu}/u.test(w))
    .join(' ')
    .replace(
      /\b(portraits?|headshots?|selfies?|visage|face)\b( professionnel(le)?| professional)?( (de|d'|of))?/giu,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  const rules =
    'Background photograph of a setting and objects only, no people, no faces, no text.';
  return `${rules} Theme: ${theme || 'a bright modern workspace'}`.slice(0, 500);
}

const SIZE = FORMATS.square.w;
const PAD = 80;
/** The soft edge above the words, and how dark the shade behind them is (enough on a white photo). */
const FADE = 200;
const SHADE = 0.58;

export function buildSlide(
  slide: Slide,
  at: { index: number; total: number; photoId: string | null; theme?: Theme; cta?: string },
  /** The height a text needs; measured by the browser. */
  fit: (el: TextEl) => number,
): Doc {
  if (at.theme === 'pro') return buildPro(slide, at, fit);
  if (at.theme === 'warm') return buildWarm(slide, at, fit);
  const rtl = isRtl(`${slide.headline} ${slide.body}`);
  const align: TextEl['align'] = rtl ? 'right' : 'left';
  const width = SIZE - PAD * 2;
  const logo = 120;
  const elements: El[] = [];

  if (at.photoId) {
    elements.push(makeImage(at.photoId, { x: 0, y: 0, w: SIZE, h: SIZE, fit: 'cover' }));
  }
  // Only a light wash over the whole picture; the real shading goes behind the words, added below.
  elements.push(
    makeShape({ fill: 'dark', x: 0, y: 0, w: SIZE, h: SIZE, opacity: 0.1 }),
    makeLogo({ x: rtl ? SIZE - PAD - logo : PAD, y: PAD, w: logo, h: logo }),
  );

  if (at.total > 1) {
    const w = 130;
    elements.push(
      makeText({
        text: `${at.index + 1}/${at.total}`,
        font: 'body',
        size: 30,
        color: 'dark',
        align: 'center',
        box: 'accent',
        boxRadius: 33,
        padding: 15,
        lineHeight: 1.2,
        x: rtl ? PAD : SIZE - PAD - w,
        y: PAD,
        w,
        h: 66,
      }),
    );
  }

  const cover = at.index === 0;
  const words: TextEl[] = [];
  words.push(
    fitted(
      makeText({ text: slide.headline.trim() || ' ', color: 'white', align, x: PAD, w: width }),
      cover ? 96 : 76,
      40,
      420,
      fit,
    ),
  );
  if (slide.body.trim()) {
    words.push(
      fitted(
        makeText({
          text: slide.body.trim(),
          font: 'body',
          bold: false,
          color: 'white',
          opacity: 0.94,
          lineHeight: 1.35,
          align,
          x: PAD,
          w: width,
        }),
        42,
        28,
        300,
        fit,
      ),
    );
  }

  // The words sit at the bottom of the picture.
  const gap = 28;
  let y = SIZE - PAD - words.reduce((n, w) => n + w.h, 0) - gap * (words.length - 1);
  // Soft edge, then an even shade behind all the words: readable on any photo, bright above.
  const top = Math.max(FADE, Math.round(y) - 30);
  const shade = { fill: 'dark' as const, x: 0, w: SIZE, opacity: SHADE, radius: 0 };
  elements.splice(
    elements.findIndex((e) => e.type === 'logo'),
    0,
    makeShape({ ...shade, shape: 'gradient', y: top - FADE, h: FADE }),
    makeShape({ ...shade, y: top, h: SIZE - top }),
  );
  for (const w of words) {
    w.y = Math.round(y);
    y += w.h + gap;
    elements.push(w);
  }

  return { format: 'square', background: 'secondary', elements };
}

export const slideFileName = (contentId: string, index: number, theme: Theme = 'photo') =>
  `slide-${contentId.slice(0, 8)}-${index + 1}${theme === 'photo' ? '' : `-${theme}`}.jpg`;

const SLIDE_NAME = /^slide-\w{1,8}-(\d{1,2})(?:-(pro|warm))?\.jpg$/;

/** The slide number in a picture's name, or null for a picture that is not one of ours. */
export function slideNumber(filename: string): number | null {
  const m = SLIDE_NAME.exec(filename);
  return m ? Number(m[1]) : null;
}

/** The theme a slide picture was made with. */
export const slideTheme = (filename: string): Theme =>
  (SLIDE_NAME.exec(filename)?.[2] as Theme | undefined) ?? 'photo';

/** Pictures are added at the end, so replacing one means taking off it and those after, then adding back. */
export function swapPlan(assetIds: string[], at: number, next: string) {
  return { detach: assetIds.slice(at), attach: [next, ...assetIds.slice(at + 1)] };
}

/** A Facebook or LinkedIn post shows at most four pictures before "+N" hides the rest. */
const MAX_POST_PICTURES = 4;

/** The first sentence of a paragraph, short enough to read on a picture. */
function keyLine(paragraph: string): string {
  const sentence = paragraph
    .trim()
    .split(/(?<=[.!?؟])\s+/u)[0]
    .trim();
  if (sentence.length <= 90) return sentence;
  const cut = sentence.slice(0, 89);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 89).trim()}…`;
}

/** What the slide pictures are made from: an Instagram post, or a Facebook or LinkedIn one turned into one. */
export interface SlidePost {
  caption: string;
  carousel: Slide[];
  cta: string;
  imageBrief: string;
  altText: string;
}

interface PostWithPictures {
  postText: string;
  cta: string;
  images?: { brief: string; altText: string }[];
  imageMode?: string;
}

/**
 * Any social post as slides, so Facebook and LinkedIn get the same branded pictures as Instagram: one picture per
 * picture idea (up to four), each with a key line of the post, the call to action on the last.
 */
export function slidePost(kind: string, content: unknown): SlidePost {
  if (kind === 'INSTAGRAM') return content as SlidePost;
  const c = content as PostWithPictures;
  const lines = (c.postText ?? '')
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    // Hashtag-only lines are not worth a picture.
    .filter((p) => p && !/^(#\S+\s*)+$/u.test(p))
    .map(keyLine);
  const ideas = c.images ?? [];
  const count = Math.max(1, Math.min(ideas.length, MAX_POST_PICTURES, lines.length || 1));
  const carousel = Array.from({ length: count }, (_, i) => ({
    headline: lines[i] ?? '',
    body: i === count - 1 ? (c.cta ?? '').trim() : '',
  }));
  return {
    caption: c.postText ?? '',
    carousel,
    cta: c.cta ?? '',
    imageBrief: ideas[0]?.brief ?? '',
    altText: ideas[0]?.altText ?? '',
  };
}

/** LinkedIn may decide a post works better as text only; then no picture is made without asking. */
export const picturesWanted = (kind: string, content: unknown) =>
  !(kind === 'LINKEDIN' && (content as PostWithPictures).imageMode === 'text');

/** Right after writing, social posts make their pictures and articles draw theirs, as soon as they open. */
export const pageAfterWriting = (m: { kind: string; id: string }) =>
  `/studio/${m.id}${m.kind === 'ARTICLE' ? '?pictures=1' : '?slides=1'}`;
