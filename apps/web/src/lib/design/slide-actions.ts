/** Browser-side work for carousel slides: loading pictures, drawing a slide to a file and attaching it. */
import {
  apiBlob,
  apiFetch,
  ApiError,
  BrandKit,
  ContentImage,
  InstagramContent,
  MediaAsset,
} from '@/lib/api';
import { Brand, DEFAULT_BRAND, Doc } from './doc';
import { ensureDocFonts, renderDoc, textHeight } from './render';
import {
  buildSlide,
  MAX_SLIDES,
  scenePrompt,
  Slide,
  slideFileName,
  slideNumber,
  slidesOf,
  slideTheme,
  swapPlan,
  Theme,
} from './slides';

export const brandOf = (kit: BrandKit | null): Brand => ({
  primary: kit?.primaryColor ?? DEFAULT_BRAND.primary,
  secondary: kit?.secondaryColor ?? DEFAULT_BRAND.secondary,
  accent: kit?.accentColor ?? DEFAULT_BRAND.accent,
  headingFont: kit?.headingFont ?? DEFAULT_BRAND.headingFont,
  bodyFont: kit?.bodyFont ?? DEFAULT_BRAND.bodyFont,
});

export async function loadImage(orgId: string, assetId: string): Promise<HTMLImageElement> {
  const blob = await apiBlob(`/organizations/${orgId}/media/${assetId}/content`);
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image'));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

async function loadBrand(orgId: string) {
  const kit = await apiFetch<BrandKit>(`/organizations/${orgId}/brand-kits/active`).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
  const logoId = kit?.mainLogoId || kit?.altLogoId;
  const logo = logoId ? await loadImage(orgId, logoId).catch(() => null) : null;
  return { brand: brandOf(kit), logo };
}

/** The design of one slide, laid out once its fonts are there. */
async function slideDoc(
  slide: Slide,
  at: Parameters<typeof buildSlide>[1],
  brand: Brand,
): Promise<Doc> {
  const build = () => buildSlide(slide, at, (el) => textHeight(el, brand));
  await ensureDocFonts(build(), brand);
  return build();
}

// The editable design behind a slide picture is kept in this browser, so edits can be continued.
const key = (assetId: string) => `aich.slide.${assetId}`;
export function rememberDesign(assetId: string, doc: Doc) {
  try {
    localStorage.setItem(key(assetId), JSON.stringify(doc));
  } catch {
    /* without it, editing starts again from the template */
  }
}
function recallDesign(assetId: string): Doc | null {
  try {
    const raw = localStorage.getItem(key(assetId));
    return raw ? (JSON.parse(raw) as Doc) : null;
  } catch {
    return null;
  }
}

const imagesPath = (orgId: string, contentId: string) =>
  `/organizations/${orgId}/content/${contentId}/images`;

async function upload(orgId: string, blob: Blob, name: string) {
  const form = new FormData();
  form.append('file', new File([blob], name, { type: 'image/jpeg' }));
  return apiFetch<MediaAsset>(`/organizations/${orgId}/media`, { method: 'POST', body: form });
}

export async function attachWithAlt(
  orgId: string,
  contentId: string,
  assetId: string,
  alt: string,
) {
  const base = imagesPath(orgId, contentId);
  await apiFetch(base, { method: 'POST', body: JSON.stringify({ assetId }) });
  if (alt.trim()) {
    await apiFetch(`${base}/${assetId}`, {
      method: 'PATCH',
      body: JSON.stringify({ altText: alt.trim().slice(0, 200) }),
    }).catch(() => undefined);
  }
}

/** Draws one picture for the post and takes it off again: it goes inside the slides, not beside them. */
async function drawPhoto(orgId: string, contentId: string, brief: string): Promise<string> {
  const base = imagesPath(orgId, contentId);
  const list = await apiFetch<ContentImage[]>(`${base}/generate`, {
    method: 'POST',
    body: JSON.stringify({ prompt: scenePrompt(brief) }),
  });
  const drawn = list[list.length - 1].assetId;
  await apiFetch(`${base}/${drawn}`, { method: 'DELETE' });
  return drawn;
}

async function jpeg(
  doc: Doc,
  brand: Brand,
  images: Map<string, HTMLImageElement>,
  logo: HTMLImageElement | null,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  renderDoc(canvas, doc, brand, { images, logo });
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export'))), 'image/jpeg', 0.92),
  );
}

/** The photo drawn for this post earlier, if there is one: using it again costs no AI picture. */
async function earlierPhoto(orgId: string, contentId: string): Promise<string | null> {
  const media = await apiFetch<MediaAsset[]>(`/organizations/${orgId}/media`);
  const name = `generated-${contentId.slice(0, 8)}`;
  return media.find((m) => m.filename.startsWith(name))?.id ?? null;
}

/**
 * Makes the carousel of a post: one photo (drawn once per post), placed in the template of every slide. If
 * the photo cannot be drawn the slides are still made, in the brand colours. Slides made before are taken
 * off only after the new ones are ready; other pictures on the post stay.
 */
export async function makeSlides(
  orgId: string,
  contentId: string,
  content: InstagramContent,
  theme: Theme,
  onStep: (step: 'photo' | number, total: number) => void,
): Promise<{ photoError: unknown }> {
  const slides = slidesOf(content);
  const base = imagesPath(orgId, contentId);
  const attached = await apiFetch<ContentImage[]>(base);
  const old = attached.filter((i) => slideNumber(i.asset.filename));
  if (attached.length - old.length + slides.length > MAX_SLIDES) {
    throw new Error('Remove some pictures first: a post can have at most 10.');
  }
  const { brand, logo } = await loadBrand(orgId);

  onStep('photo', slides.length);
  const images = new Map<string, HTMLImageElement>();
  let photoId: string | null = null;
  let photoError: unknown = null;
  try {
    photoId =
      (await earlierPhoto(orgId, contentId)) ??
      (await drawPhoto(orgId, contentId, content.imageBrief));
    images.set(photoId, await loadImage(orgId, photoId));
  } catch (e) {
    photoId = null;
    photoError = e;
  }

  const made: { id: string; alt: string; doc: Doc }[] = [];
  for (const [index, slide] of slides.entries()) {
    onStep(index, slides.length);
    const at = { index, total: slides.length, photoId, theme, cta: content.cta };
    const doc = await slideDoc(slide, at, brand);
    const asset = await upload(
      orgId,
      await jpeg(doc, brand, images, logo),
      slideFileName(contentId, index, theme),
    );
    made.push({ id: asset.id, alt: `${slide.headline} ${slide.body}`, doc });
  }

  for (const i of old) await apiFetch(`${base}/${i.assetId}`, { method: 'DELETE' });
  for (const m of made) {
    await attachWithAlt(orgId, contentId, m.id, m.alt);
    rememberDesign(m.id, m.doc);
  }
  return { photoError };
}

/**
 * The design to open when a slide is edited: the one saved in this browser, else the template again with the
 * post's drawn photo. A picture that is not one of ours opens as the page itself.
 */
export async function designOfPicture(
  orgId: string,
  contentId: string,
  image: ContentImage,
  content: InstagramContent,
  brand: Brand,
): Promise<Doc> {
  const known = recallDesign(image.assetId);
  if (known) return known;
  const n = slideNumber(image.asset.filename);
  const slides = slidesOf(content);
  if (n && slides[n - 1]) {
    return slideDoc(
      slides[n - 1],
      {
        index: n - 1,
        total: slides.length,
        photoId: await earlierPhoto(orgId, contentId),
        theme: slideTheme(image.asset.filename),
        cta: content.cta,
      },
      brand,
    );
  }
  return slideDoc(
    { headline: '', body: '' },
    { index: 0, total: 1, photoId: image.assetId },
    brand,
  ).then((d) => ({ ...d, elements: d.elements.slice(0, 1) }));
}

/** Puts an edited picture back where the old one was. */
export async function replacePicture(
  orgId: string,
  contentId: string,
  oldAssetId: string,
  blob: Blob,
  doc: Doc,
) {
  const base = imagesPath(orgId, contentId);
  const current = await apiFetch<ContentImage[]>(base);
  const at = current.findIndex((i) => i.assetId === oldAssetId);
  if (at < 0) throw new Error('The picture is no longer attached to this post.');
  // Upload first: if that fails nothing on the post has changed.
  const asset = await upload(orgId, blob, current[at].asset.filename);
  const plan = swapPlan(
    current.map((i) => i.assetId),
    at,
    asset.id,
  );
  for (const id of plan.detach) await apiFetch(`${base}/${id}`, { method: 'DELETE' });
  for (const id of plan.attach) {
    const was = current.find((i) => i.assetId === (id === asset.id ? oldAssetId : id));
    await attachWithAlt(orgId, contentId, id, was?.altText ?? '');
  }
  rememberDesign(asset.id, doc);
}
