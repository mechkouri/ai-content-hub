export {};

interface El {
  type: string;
  text?: string;
  assetId?: string;
  align?: string;
  shape?: string;
  opacity?: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Doc {
  format: string;
  background: string;
  elements: El[];
}
type Slide = { headline: string; body: string };

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/design/slides') as {
  slidesOf: (c: { carousel: Slide[]; caption: string; cta: string }) => Slide[];
  scenePrompt: (brief: string) => string;
  buildSlide: (
    slide: Slide,
    at: { index: number; total: number; photoId: string | null },
    fit: (el: { size: number; text: string }) => number,
  ) => Doc;
  slideFileName: (contentId: string, index: number) => string;
  slideNumber: (filename: string) => number | null;
  swapPlan: (
    assetIds: string[],
    at: number,
    next: string,
  ) => { detach: string[]; attach: string[] };
};

const texts = (d: Doc) => d.elements.filter((e) => e.type === 'text').map((e) => e.text);
const fit = (el: { size: number; text: string }) => el.size * Math.ceil(el.text.length / 20 || 1);

describe('the slides of a post', () => {
  it('uses the carousel the writer made, up to ten', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ headline: `H${i}`, body: '' }));
    expect(lib.slidesOf({ carousel: many, caption: 'c', cta: '' })).toHaveLength(10);
  });

  it('makes one cover from the caption when there is no carousel', () => {
    expect(
      lib.slidesOf({ carousel: [], caption: 'New shop open\nCome and see', cta: 'Visit us' }),
    ).toEqual([{ headline: 'New shop open', body: 'Visit us' }]);
  });
});

describe('the picture prompt', () => {
  it('never asks the AI to draw a named person', () => {
    const p = lib.scenePrompt(
      'Un portrait professionnel de Said Mechkouri devant un fond neutre avec un ordinateur portable',
    );
    expect(p).not.toMatch(/Said|Mechkouri|portrait/i);
    expect(p).toContain('ordinateur portable');
    expect(p).toMatch(/no people, no faces, no text/);
  });

  it('stays within the limit the server accepts', () => {
    expect(lib.scenePrompt('a desk '.repeat(200)).length).toBeLessThanOrEqual(500);
  });
});

describe('one slide design', () => {
  const slide = { headline: 'Full-Stack developer', body: 'Based in Marrakech.' };

  it('puts the picture inside the template, under the words', () => {
    const d = lib.buildSlide(slide, { index: 0, total: 3, photoId: 'photo1' }, fit);
    expect(d.format).toBe('square');
    expect(d.elements[0]).toMatchObject({ type: 'image', assetId: 'photo1', w: 1080, h: 1080 });
    expect(texts(d)).toEqual(['1/3', 'Full-Stack developer', 'Based in Marrakech.']);
    for (const e of d.elements.filter((x) => x.type === 'text')) {
      expect(e.y).toBeGreaterThanOrEqual(0);
      expect(e.y + e.h).toBeLessThanOrEqual(1080);
    }
  });

  it('keeps the picture bright and shades it only behind the words', () => {
    const d = lib.buildSlide(slide, { index: 0, total: 3, photoId: 'photo1' }, fit);
    const shades = d.elements.filter((e) => e.type === 'shape');
    const full = shades.filter((e) => e.h === 1080);
    for (const s of full) expect(s.opacity).toBeLessThanOrEqual(0.15);
    const firstWords = Math.min(
      ...d.elements.filter((e) => e.type === 'text' && e.text !== '1/3').map((e) => e.y),
    );
    const fade = shades.find((e) => e.shape === 'gradient')!;
    const panel = shades.find((e) => e.shape !== 'gradient' && e.h < 1080)!;
    // All the words sit on an even shade that is dark enough even on a white photo.
    expect(panel.y).toBeLessThanOrEqual(firstWords);
    expect(panel.y + panel.h).toBe(1080);
    expect(panel.opacity).toBeGreaterThanOrEqual(0.5);
    // It fades in with a soft edge and leaves the top of the picture alone.
    expect(fade.y + fade.h).toBe(panel.y);
    expect(fade.opacity).toBe(panel.opacity);
    expect(fade.y).toBeGreaterThanOrEqual(400);
  });

  it('works without a picture, without a number and in Arabic', () => {
    const d = lib.buildSlide(
      { headline: 'مطور ويب', body: '' },
      { index: 0, total: 1, photoId: null },
      fit,
    );
    expect(d.elements.some((e) => e.type === 'image')).toBe(false);
    expect(texts(d)).toEqual(['مطور ويب']);
    expect(d.elements.find((e) => e.type === 'text')?.align).toBe('right');
  });
});

describe('keeping the slides in order', () => {
  it('recognises its own pictures by name', () => {
    const name = lib.slideFileName('abcd1234-ffff', 2);
    expect(name).toBe('slide-abcd1234-3.jpg');
    expect(lib.slideNumber(name)).toBe(3);
    expect(lib.slideNumber('holiday.jpg')).toBeNull();
  });

  it('replaces one picture without moving the others', () => {
    expect(lib.swapPlan(['a', 'b', 'c'], 1, 'B')).toEqual({
      detach: ['b', 'c'],
      attach: ['B', 'c'],
    });
    expect(lib.swapPlan(['a'], 0, 'A')).toEqual({ detach: ['a'], attach: ['A'] });
  });
});
