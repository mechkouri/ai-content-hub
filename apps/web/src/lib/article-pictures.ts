// Which pictures a new article needs and where they go. Pure code: the editor draws the pictures one by one (so
// a limit reached half way keeps what was made) and then writes them into the text with placePictures.
import type { ArticleContent } from './api';
import { parsePicture, writePicture } from './article-images';

export interface PictureIdea {
  /** What to draw. Never asks for text in the picture. */
  prompt: string;
  /** The description search engines and screen readers use (in the article's language). */
  alt: string;
  /** The section the picture goes in, or null for the start of the article. */
  section: number | null;
}

export interface PlacedPicture {
  assetId: string;
  alt: string;
  section: number | null;
  /** Shown under the picture: the credit of a free photo. */
  caption?: string;
}

const NO_TEXT = ' Photo style, natural light, no text, no logos, no watermark.';

const clip = (text: string, max: number) => text.trim().slice(0, max).trim();

/** What a section picture shows, with the article it belongs to; search engines read up to about 125 characters. */
const sectionAlt = (heading: string, title: string) => {
  const both = title ? `${heading} – ${title}` : heading;
  return clip(both.length <= 125 ? both : heading, 500);
};

/**
 * Two or three pictures: the first for the top (from the writer's own image idea), the others spread over the
 * article, each about the section it sits in. Short articles get fewer.
 */
export function pictureIdeas(
  a: Pick<ArticleContent, 'h1' | 'sections'> & Partial<ArticleContent>,
): PictureIdea[] {
  const title = a.h1?.trim() || '';
  const idea = a.featuredImageBrief?.trim() || title;
  const first: PictureIdea = {
    prompt: clip(idea + NO_TEXT, 500),
    alt: clip(a.imageAltText?.trim() || title || idea, 500),
    section: null,
  };
  const n = a.sections?.length ?? 0;
  const wanted = n >= 4 ? 2 : n >= 1 ? 1 : 0;
  const at: number[] = [];
  for (let k = 1; k <= wanted; k++) {
    let index = Math.min(n - 1, Math.round((n * k) / (wanted + 1)));
    while (at.includes(index) && index < n - 1) index++;
    if (!at.includes(index)) at.push(index);
  }
  const others = at
    .sort((x, y) => x - y)
    .map((index): PictureIdea => {
      const heading = a.sections[index].heading.trim();
      return {
        prompt: clip(
          `${heading}. An illustration for an article titled "${title}".${NO_TEXT}`,
          500,
        ),
        alt: sectionAlt(heading, title),
        section: index,
      };
    });
  return [first, ...others];
}

const hasAsset = (text: string, assetId: string) =>
  text.split(/\n{2,}/).some((p) => parsePicture(p)?.assetId === assetId.toLowerCase());

/** The article with each picture added as a paragraph of its own at the end of its place. The original is unchanged. */
export function placePictures(a: ArticleContent, placed: PlacedPicture[]): ArticleContent {
  const out: ArticleContent = { ...a, sections: a.sections.map((s) => ({ ...s })) };
  const add = (text: string, p: PlacedPicture) =>
    hasAsset(text, p.assetId)
      ? text
      : `${text.replace(/\s+$/, '')}${text.trim() ? '\n\n' : ''}${writePicture({
          assetId: p.assetId,
          alt: p.alt,
          caption: p.caption ?? '',
        })}`;
  for (const p of placed) {
    if (p.section === null || !out.sections[p.section]) {
      out.introduction = add(out.introduction ?? '', p);
    } else {
      out.sections[p.section].body = add(out.sections[p.section].body ?? '', p);
    }
  }
  return out;
}

/** Whether the article already shows at least one picture in its text. */
export function hasPictures(
  a: Pick<ArticleContent, 'introduction' | 'sections' | 'conclusion'>,
): boolean {
  const texts = [
    a.introduction,
    a.conclusion,
    ...a.sections.flatMap((s) => [s.body, ...(s.subsections ?? []).map((x) => x.body)]),
  ];
  return texts.some((t) => (t ?? '').split(/\n{2,}/).some((p) => parsePicture(p) !== null));
}

/** The article without its pictures, to put other ones in. The original is unchanged. */
export function removePictures(a: ArticleContent): ArticleContent {
  const strip = (text: string) =>
    (text ?? '')
      .split(/\n{2,}/)
      .filter((p) => parsePicture(p) === null)
      .join('\n\n');
  return {
    ...a,
    introduction: strip(a.introduction),
    conclusion: strip(a.conclusion),
    sections: a.sections.map((s) => ({
      ...s,
      body: strip(s.body),
      ...(s.subsections
        ? { subsections: s.subsections.map((x) => ({ ...x, body: strip(x.body) })) }
        : {}),
    })),
  };
}
