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
    at: {
      index: number;
      total: number;
      photoId: string | null;
      theme?: 'pro' | 'warm' | 'photo';
      cta?: string;
    },
    fit: (el: { size: number; text: string }) => number,
  ) => Doc;
  slideFileName: (contentId: string, index: number, theme?: 'pro' | 'warm' | 'photo') => string;
  slideTheme: (filename: string) => 'pro' | 'warm' | 'photo';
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

describe('the Pro theme', () => {
  const slide = { headline: 'Full-Stack developer', body: 'Based in Marrakech.' };
  const make = (index: number, total = 4, photoId: string | null = 'photo1', s = slide) =>
    lib.buildSlide(s, { index, total, photoId, theme: 'pro', cta: 'Visit my portfolio' }, fit);
  const words = (d: Doc) => d.elements.filter((e) => e.type === 'text');
  const inside = (d: Doc) => {
    for (const e of d.elements) {
      expect(e.x).toBeGreaterThanOrEqual(0);
      expect(e.x + e.w).toBeLessThanOrEqual(1080);
      expect(e.y).toBeGreaterThanOrEqual(0);
      expect(e.y + e.h).toBeLessThanOrEqual(1350);
    }
  };

  it('uses the tall 4:5 shape on every slide and keeps everything on the page', () => {
    for (let i = 0; i < 4; i++) {
      const d = make(i);
      expect(d.format).toBe('portrait');
      inside(d);
      expect(d.elements.length).toBeLessThanOrEqual(80);
    }
  });

  it('opens with a full photo cover that invites a swipe', () => {
    const d = make(0);
    expect(d.elements[0]).toMatchObject({ type: 'image', w: 1080, h: 1350 });
    expect(texts(d)).toContain('→');
    expect(texts(d)).toContain(slide.headline);
  });

  it('numbers the middle slides and puts their words on a light page, under the photo', () => {
    const d = make(1);
    expect(d.background).toBe('white');
    const photo = d.elements.find((e) => e.type === 'image')!;
    expect(photo.h).toBeLessThan(700);
    expect(texts(d)).toContain('02');
    const headline = words(d).find((e) => e.text === slide.headline)!;
    expect(headline.y).toBeGreaterThanOrEqual(photo.y + photo.h);
    // The headline stays in the same place from one slide to the next.
    expect(words(make(2)).find((e) => e.text === slide.headline)!.y).toBe(headline.y);
  });

  it('ends with the call to action', () => {
    expect(texts(make(3))).toContain('Visit my portfolio');
    expect(texts(make(1))).not.toContain('Visit my portfolio');
  });

  it('shows how far along the reader is', () => {
    const steps = (d: Doc) => d.elements.filter((e) => e.type === 'shape' && e.h === 8);
    expect(steps(make(1))).toHaveLength(4);
    expect(steps(make(0, 1))).toHaveLength(0);
  });

  it('works without a photo, with one slide, and mirrored in Arabic', () => {
    inside(make(1, 4, null));
    expect(texts(make(0, 1))).not.toContain('→');
    const d = make(0, 3, null, { headline: 'مطور ويب', body: 'مراكش' });
    inside(d);
    expect(texts(d)).toContain('←');
    expect(d.elements.find((e) => e.type === 'text')?.align).toBe('right');
  });

  it('remembers the theme in the picture name', () => {
    const name = lib.slideFileName('abcd1234-ffff', 0, 'pro');
    expect(name).toBe('slide-abcd1234-1-pro.jpg');
    expect(lib.slideNumber(name)).toBe(1);
    expect(lib.slideTheme(name)).toBe('pro');
    expect(lib.slideTheme('slide-abcd1234-1.jpg')).toBe('photo');
  });
});

describe('a picture in a box', () => {
  it('is cropped to the box, so it cannot run behind the words below', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { renderDoc } = require('../../web/src/lib/design/render') as {
      renderDoc: (canvas: unknown, doc: unknown, brand: unknown, o: unknown) => void;
    };
    const calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_, name: string) => () => void calls.push(name),
        set: () => true,
      },
    );
    renderDoc(
      { width: 0, height: 0, getContext: () => ctx },
      {
        format: 'portrait',
        background: 'white',
        elements: [
          {
            id: 'a',
            type: 'image',
            assetId: 'p',
            fit: 'cover',
            radius: 0,
            rotation: 0,
            opacity: 1,
            x: 0,
            y: 0,
            w: 1080,
            h: 540,
          },
        ],
      },
      {},
      { images: new Map([['p', { naturalWidth: 1024, naturalHeight: 1024 }]]), logo: null },
    );
    expect(calls.indexOf('clip')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('clip')).toBeLessThan(calls.indexOf('drawImage'));
  });
});

describe('the Warm theme', () => {
  const short = { headline: 'Creative studio', body: 'Based in Marrakech.' };
  const long = {
    headline: 'A very long headline '.repeat(6),
    body: 'And a long body. '.repeat(12),
  };
  const make = (index: number, total = 4, photoId: string | null = 'photo1', s = short) =>
    lib.buildSlide(s, { index, total, photoId, theme: 'warm', cta: 'Visit my portfolio' }, fit);

  it('is tall, and its words stay on the page and clear of the photo, however long', () => {
    for (const s of [short, long]) {
      for (let i = 0; i < 4; i++) {
        const d = make(i, 4, 'photo1', s);
        expect(d.format).toBe('portrait');
        expect(d.elements.length).toBeLessThanOrEqual(80);
        const photo = d.elements.find((e) => e.type === 'image')!;
        expect(photo.h).toBeGreaterThanOrEqual(250);
        for (const e of d.elements.filter((x) => x.type === 'text' || x.type === 'image')) {
          expect(e.x).toBeGreaterThanOrEqual(0);
          expect(e.x + e.w).toBeLessThanOrEqual(1080);
          expect(e.y).toBeGreaterThanOrEqual(0);
          expect(e.y + e.h).toBeLessThanOrEqual(1350);
        }
        for (const t of d.elements.filter((x) => x.type === 'text')) {
          // Labels such as the number and the arrow may sit on the photo; sentences may not.
          if ((t.text ?? '').length < 4) continue;
          expect(t.y >= photo.y + photo.h || t.y + t.h <= photo.y).toBe(true);
        }
      }
    }
  });

  it('numbers the middle slides, ends with the call to action and shows progress', () => {
    expect(texts(make(0))).toContain('→');
    expect(texts(make(1))).toContain('02');
    expect(texts(make(3))).toContain('Visit my portfolio');
    expect(texts(make(1))).not.toContain('Visit my portfolio');
    expect(make(2).elements.filter((e) => e.type === 'shape' && e.h === 8)).toHaveLength(4);
  });

  it('works without a photo and mirrored in Arabic, and its name is remembered', () => {
    expect(make(0, 3, null).elements.some((e) => e.type === 'image')).toBe(false);
    const d = make(0, 3, null, { headline: 'مطور ويب', body: 'مراكش' });
    expect(texts(d)).toContain('←');
    const name = lib.slideFileName('abcd1234-ffff', 1, 'warm');
    expect(name).toBe('slide-abcd1234-2-warm.jpg');
    expect(lib.slideTheme(name)).toBe('warm');
    expect(lib.slideNumber(name)).toBe(2);
  });
});

describe('Facebook and LinkedIn pictures from the same templates', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const more = require('../../web/src/lib/design/slides') as {
    slidePost: (
      kind: string,
      c: any,
    ) => {
      caption: string;
      carousel: Slide[];
      cta: string;
      imageBrief: string;
      altText: string;
    };
    picturesWanted: (kind: string, c: any) => boolean;
    pageAfterWriting: (m: { kind: string; id: string }) => string;
  };
  const post = {
    postText:
      'Nouvelle formation HACCP à Casablanca! Inscrivez-vous vite.\n\nLe programme couvre les sept principes.\n\nPlaces limitées.\n\n#haccp #formation',
    cta: 'Réservez votre place',
    images: [
      { brief: 'a clean professional kitchen', altText: 'Une cuisine propre' },
      { brief: 'a trainer', altText: 'Un formateur' },
    ],
    hashtags: ['#haccp'],
  };

  it('makes one picture per picture idea, with the key lines of the post on them', () => {
    const s = more.slidePost('FACEBOOK', post);
    expect(s.carousel).toEqual([
      { headline: 'Nouvelle formation HACCP à Casablanca!', body: '' },
      { headline: 'Le programme couvre les sept principes.', body: 'Réservez votre place' },
    ]);
    expect(s).toMatchObject({
      caption: post.postText,
      cta: post.cta,
      imageBrief: 'a clean professional kitchen',
      altText: 'Une cuisine propre',
    });
  });

  it('always makes at least one picture and at most four', () => {
    expect(more.slidePost('LINKEDIN', { ...post, images: [], imageMode: 'text' }).carousel).toEqual(
      [{ headline: 'Nouvelle formation HACCP à Casablanca!', body: 'Réservez votre place' }],
    );
    const six = Array.from({ length: 6 }, () => post.images[0]);
    const many = more.slidePost('FACEBOOK', {
      ...post,
      postText: 'Un. Deux.\n\nTrois.\n\nQuatre.\n\nCinq.\n\nSix.',
      images: six,
    }).carousel;
    expect(many.map((s) => s.headline)).toEqual(['Un.', 'Trois.', 'Quatre.', 'Cinq.']);
  });

  it('keeps a long first line short enough for a picture', () => {
    const long = `${'mot '.repeat(40)}fin.`;
    const [cover] = more.slidePost('FACEBOOK', { ...post, postText: long }).carousel;
    expect(cover.headline.length).toBeLessThanOrEqual(90);
    expect(cover.headline.endsWith('…')).toBe(true);
  });

  it('leaves an Instagram post as it is', () => {
    const ig = {
      caption: 'c',
      carousel: [{ headline: 'h', body: 'b' }],
      cta: '',
      imageBrief: 'x',
      altText: 'y',
      hashtags: [],
    };
    expect(more.slidePost('INSTAGRAM', ig)).toBe(ig);
  });

  it('makes the pictures right after writing, unless LinkedIn chose text only', () => {
    expect(more.pageAfterWriting({ kind: 'FACEBOOK', id: 'p1' })).toBe('/studio/p1?slides=1');
    expect(more.pageAfterWriting({ kind: 'LINKEDIN', id: 'p1' })).toBe('/studio/p1?slides=1');
    expect(more.pageAfterWriting({ kind: 'INSTAGRAM', id: 'p1' })).toBe('/studio/p1?slides=1');
    expect(more.pageAfterWriting({ kind: 'ARTICLE', id: 'p1' })).toBe('/studio/p1?pictures=1');
    expect(more.picturesWanted('LINKEDIN', { ...post, imageMode: 'text' })).toBe(false);
    expect(more.picturesWanted('LINKEDIN', { ...post, imageMode: 'image' })).toBe(true);
    expect(more.picturesWanted('FACEBOOK', post)).toBe(true);
  });
});

describe('one picture is not plural', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { en, fr } = require('../../web/src/lib/i18n/messages') as Record<
    string,
    Record<string, string>
  >;
  it('has a wording for exactly one', () => {
    expect(en['sl.noneOne']).toBe('This post has 1 picture to make and none yet.');
    expect(en['sl.downloadOne']).toBe('Download the picture');
    expect(fr['sl.downloadOne']).toBe('Télécharger l’image');
  });
});
