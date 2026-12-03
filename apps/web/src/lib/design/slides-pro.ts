/**
 * The Pro carousel theme: tall 4:5 slides. A full-photo cover, numbered pages with the words on a light
 * ground in the same place every time, a closing call to action, and a progress line.
 * Words only ever sit on white or near-black, so any brand colours stay readable.
 */
import { Doc, El, FORMATS, isRtl, makeImage, makeLogo, makeShape, makeText, TextEl } from './doc';
import { fitted } from './fit';

const { w: W, h: H } = FORMATS.portrait;
const M = 90;
const WIDTH = W - M * 2;
/** Height of the photo on the numbered pages, and where their headline always starts. */
const BAND = 540;
const HEADLINE_Y = 660;

export interface ProAt {
  index: number;
  total: number;
  photoId: string | null;
  cta?: string;
}

type Fit = (el: TextEl) => number;

export function buildPro(slide: { headline: string; body: string }, at: ProAt, fit: Fit): Doc {
  const rtl = isRtl(`${slide.headline} ${slide.body}`);
  const align: TextEl['align'] = rtl ? 'right' : 'left';
  /** Mirrors a left position for right-to-left text. */
  const side = (x: number, w: number) => (rtl ? W - x - w : x);
  const headline = slide.headline.trim() || ' ';
  const body = slide.body.trim();
  const photo = (h: number, opacity = 1): El[] =>
    at.photoId ? [makeImage(at.photoId, { x: 0, y: 0, w: W, h, fit: 'cover', opacity })] : [];
  const logo = (y: number, x = side(M, 120)) => makeLogo({ x, y, w: 120, h: 120 });
  const accentBar = (x: number, y: number) =>
    makeShape({ fill: 'accent', x, y, w: 110, h: 10, radius: 5 });
  const words = (
    text: string,
    over: Partial<TextEl>,
    from: number,
    to: number,
    room: number,
  ): TextEl => fitted(makeText({ text, align, x: M, w: WIDTH, ...over }), from, to, room, fit);
  const bodyStyle: Partial<TextEl> = { font: 'body', bold: false, lineHeight: 1.4 };

  /** One bar per slide at the bottom, filled up to this one. */
  const progress = (light: boolean): El[] => {
    if (at.total < 2) return [];
    const gap = 10;
    const w = (WIDTH - gap * (at.total - 1)) / at.total;
    return Array.from({ length: at.total }, (_, i) => {
      const done = i <= at.index;
      return makeShape({
        fill: done ? 'accent' : light ? 'dark' : 'white',
        opacity: done ? 1 : light ? 0.14 : 0.3,
        x: side(M + i * (w + gap), w),
        y: H - 70,
        w,
        h: 8,
        radius: 4,
      });
    });
  };

  const cover = at.index === 0;
  const last = at.total > 1 && at.index === at.total - 1;

  if (cover) {
    const swipe = at.total > 1;
    const title = words(headline, { color: 'white', lineHeight: 1.1 }, 112, 44, 460);
    const sub = body
      ? words(body, { ...bodyStyle, color: 'white', opacity: 0.92 }, 42, 28, 220)
      : null;
    const bottom = swipe ? H - 230 : H - 110;
    if (sub) sub.y = Math.round(bottom - sub.h);
    title.y = Math.round((sub ? sub.y - 28 : bottom) - title.h);
    const shadeTop = Math.max(260, title.y - 90);
    const shade = { fill: 'dark' as const, x: 0, w: W, opacity: 0.72, radius: 0 };
    return {
      format: 'portrait',
      background: 'dark',
      elements: [
        ...photo(H),
        makeShape({ ...shade, shape: 'gradient', y: shadeTop - 260, h: 260 }),
        makeShape({ ...shade, y: shadeTop, h: H - shadeTop }),
        logo(M),
        accentBar(side(M, 110), title.y - 44),
        title,
        ...(sub ? [sub] : []),
        ...(swipe
          ? [
              makeText({
                text: rtl ? '←' : '→',
                font: 'body',
                size: 56,
                color: 'dark',
                align: 'center',
                box: 'white',
                boxRadius: 40,
                padding: 6,
                lineHeight: 1.2,
                x: side(W - M - 140, 140),
                y: H - 190,
                w: 140,
                h: 80,
              }),
            ]
          : []),
        ...progress(false),
      ],
    };
  }

  if (last) {
    const centred: Partial<TextEl> = { color: 'white', align: 'center' };
    const title = words(headline, { ...centred, lineHeight: 1.12 }, 96, 44, 360);
    const sub = body ? words(body, { ...bodyStyle, ...centred, opacity: 0.85 }, 42, 28, 220) : null;
    const label = (at.cta ?? '').trim();
    const button = label
      ? words(
          label,
          {
            font: 'body',
            color: 'dark',
            align: 'center',
            box: 'white',
            boxRadius: 36,
            padding: 30,
            lineHeight: 1.25,
            x: (W - 820) / 2,
            w: 820,
          },
          40,
          28,
          200,
        )
      : null;
    const total = 54 + title.h + (sub ? 28 + sub.h : 0) + (button ? 60 + button.h : 0);
    let y = Math.max(240, Math.round((H - total) / 2));
    const bar = accentBar((W - 110) / 2, y);
    y += 54;
    title.y = y;
    y += title.h;
    if (sub) {
      sub.y = y + 28;
      y = sub.y + sub.h;
    }
    if (button) button.y = y + 60;
    return {
      format: 'portrait',
      background: 'dark',
      elements: [
        ...photo(H, 0.22),
        logo(M, (W - 120) / 2),
        bar,
        title,
        ...(sub ? [sub] : []),
        ...(button ? [button] : []),
        ...progress(false),
      ],
    };
  }

  const title = words(headline, { color: 'dark', lineHeight: 1.12 }, 88, 40, 260);
  title.y = HEADLINE_Y;
  const elements: El[] = [
    ...(at.photoId
      ? photo(BAND)
      : [makeShape({ fill: 'primary', x: 0, y: 0, w: W, h: BAND, radius: 0 })]),
    makeShape({ fill: 'accent', x: 0, y: BAND, w: W, h: 10, radius: 0 }),
    logo(M - 30),
    makeText({
      text: String(at.index + 1).padStart(2, '0'),
      size: 60,
      color: 'white',
      align: 'center',
      box: 'dark',
      boxRadius: 24,
      padding: 20,
      lineHeight: 1.2,
      x: side(M, 150),
      y: BAND - 56,
      w: 150,
      h: 112,
    }),
    title,
  ];
  if (body) {
    const y = title.y + title.h + 32;
    const sub = words(body, { ...bodyStyle, color: 'dark', opacity: 0.8 }, 50, 28, H - 130 - y);
    sub.y = y;
    elements.push(sub);
  }
  elements.push(...progress(true));
  return { format: 'portrait', background: 'white', elements };
}
