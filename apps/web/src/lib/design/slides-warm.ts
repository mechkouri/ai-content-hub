/**
 * The Warm carousel theme: tall 4:5 slides in terracotta, peach and cream, with large soft circles, a very
 * large headline and the photo in a rounded card. The colours are the theme's own, not the brand's, and
 * words never lie on the photo.
 */
import { Doc, El, FORMATS, isRtl, makeImage, makeLogo, makeShape, makeText, TextEl } from './doc';
import { fitted, progressBars, SlideAt } from './slide-parts';

const { w: W, h: H } = FORMATS.portrait;
const M = 90;
const WIDTH = W - M * 2;

const TERRACOTTA = '#a8471f';
const PEACH = '#f4a877';
const CREAM = '#fff4ea';
const BROWN = '#3f1d0f';

export function buildWarm(
  slide: { headline: string; body: string },
  at: SlideAt,
  fit: (el: TextEl) => number,
): Doc {
  const rtl = isRtl(`${slide.headline} ${slide.body}`);
  const align: TextEl['align'] = rtl ? 'right' : 'left';
  const side = (x: number, w: number) => (rtl ? W - x - w : x);
  const headline = slide.headline.trim() || ' ';
  const body = slide.body.trim();
  const cover = at.index === 0;
  const last = at.total > 1 && at.index === at.total - 1;
  const light = !cover && !last;

  const words = (
    text: string,
    over: Partial<TextEl>,
    from: number,
    to: number,
    room: number,
  ): TextEl => fitted(makeText({ text, align, x: M, w: WIDTH, ...over }), from, to, room, fit);
  const bodyStyle: Partial<TextEl> = { font: 'body', bold: false, lineHeight: 1.4 };
  const circle = (x: number, y: number, size: number, fill: string, opacity: number) =>
    makeShape({ shape: 'ellipse', fill, opacity, x: side(x, size), y, w: size, h: size });
  /** A rounded card holding the photo, or a plain peach one without it. */
  const card = (x: number, y: number, w: number, h: number, radius: number): El =>
    at.photoId
      ? makeImage(at.photoId, { x, y, w, h, fit: 'cover', radius })
      : makeShape({ fill: PEACH, x, y, w, h, radius });
  const label = (text: string, over: Partial<TextEl>): TextEl =>
    makeText({ text, align: 'center', lineHeight: 1.2, boxRadius: 40, ...over });
  const progress = progressBars(
    at,
    rtl,
    { fill: light ? TERRACOTTA : CREAM },
    { fill: light ? BROWN : CREAM, opacity: light ? 0.14 : 0.35 },
  );
  const circles = light
    ? [circle(700, 820, 620, PEACH, 0.28), circle(-200, 1080, 420, PEACH, 0.2)]
    : [circle(620, -220, 700, PEACH, 0.4), circle(-260, 860, 640, BROWN, 0.28)];
  const logo = makeLogo({ x: side(M, 120), y: 80, w: 120, h: 120 });

  if (light) {
    const title = words(headline, { color: BROWN, lineHeight: 1.08 }, 92, 40, 240);
    title.y = 720;
    const elements: El[] = [
      ...circles,
      card(M, M, WIDTH, 520, 48),
      makeLogo({ x: side(M + 30, 120), y: M + 30, w: 120, h: 120 }),
      label(String(at.index + 1).padStart(2, '0'), {
        size: 60,
        color: 'white',
        box: TERRACOTTA,
        boxRadius: 56,
        padding: 20,
        x: side(M + 40, 150),
        y: M + 520 - 56,
        w: 150,
        h: 112,
      }),
      title,
    ];
    if (body) {
      const y = title.y + title.h + 32;
      const sub = words(body, { ...bodyStyle, color: BROWN }, 48, 28, H - 130 - y);
      sub.y = y;
      elements.push(sub);
    }
    return { format: 'portrait', background: CREAM, elements: [...elements, ...progress] };
  }

  if (cover) {
    const title = words(
      headline,
      { color: 'white', lineHeight: 1.02 },
      // A one-word title can be huge; longer words at that size would be squeezed to fit the width.
      headline.length <= 8 ? 188 : 132,
      48,
      340,
    );
    title.y = 250;
    let y = title.y + title.h;
    const sub = body ? words(body, { ...bodyStyle, color: CREAM }, 44, 28, 170) : null;
    if (sub) {
      sub.y = y + 24;
      y = sub.y + sub.h;
    }
    const top = y + 56;
    const height = H - 110 - top;
    return {
      format: 'portrait',
      background: TERRACOTTA,
      elements: [
        ...circles,
        logo,
        title,
        ...(sub ? [sub] : []),
        card(M, top, WIDTH, height, 48),
        ...(at.total > 1
          ? [
              label(rtl ? '←' : '→', {
                font: 'body',
                size: 56,
                color: BROWN,
                box: CREAM,
                padding: 6,
                x: side(W - M - 170, 140),
                y: top + height - 110,
                w: 140,
                h: 80,
              }),
            ]
          : []),
        ...progress,
      ],
    };
  }

  const centred: Partial<TextEl> = { align: 'center' };
  const title = words(headline, { ...centred, color: 'white', lineHeight: 1.08 }, 108, 44, 300);
  title.y = at.photoId ? 510 : 420;
  let y = title.y + title.h;
  const sub = body ? words(body, { ...centred, ...bodyStyle, color: CREAM }, 42, 28, 160) : null;
  if (sub) {
    sub.y = y + 24;
    y = sub.y + sub.h;
  }
  const cta = (at.cta ?? '').trim();
  const button = cta
    ? words(
        cta,
        {
          ...centred,
          font: 'body',
          color: BROWN,
          box: CREAM,
          boxRadius: 44,
          padding: 30,
          lineHeight: 1.25,
          x: (W - 820) / 2,
          w: 820,
        },
        40,
        28,
        180,
      )
    : null;
  if (button) button.y = y + 48;
  return {
    format: 'portrait',
    background: TERRACOTTA,
    elements: [
      ...circles,
      logo,
      // A round portrait of the photo above the closing words.
      ...(at.photoId ? [card((W - 340) / 2, 110, 340, 340, 170)] : []),
      title,
      ...(sub ? [sub] : []),
      ...(button ? [button] : []),
      ...progress,
    ],
  };
}
