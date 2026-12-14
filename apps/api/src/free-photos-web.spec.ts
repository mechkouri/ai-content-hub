export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/free-photos') as {
  providerOrder: (p: { id: string; available: boolean }[]) => string[];
  pickPhoto: <
    T extends { id: string; provider: string; width: number | null; height: number | null },
  >(
    found: T[],
    used: Set<string>,
  ) => T | null;
  pictureSource: (saved: string | null) => 'ai' | 'free';
  findPhoto: (
    order: string[],
    search: (p: string) => Promise<any[]>,
    used: Set<string>,
  ) => Promise<{ photo: any; error: unknown }>;
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pictures = require('../../web/src/lib/article-pictures') as {
  placePictures: (
    a: any,
    placed: { assetId: string; alt: string; section: number | null; caption?: string }[],
  ) => any;
};

const photo = (id: string, width: number | null, height: number | null, provider = 'pexels') => ({
  id,
  provider,
  width,
  height,
});

describe('free photos for an article', () => {
  it('searches the sites with a key first, and Openverse last', () => {
    expect(
      lib.providerOrder([
        { id: 'openverse', available: true },
        { id: 'pexels', available: true },
        { id: 'pixabay', available: true },
      ]),
    ).toEqual(['pexels', 'pixabay', 'openverse']);
    expect(
      lib.providerOrder([
        { id: 'openverse', available: true },
        { id: 'pexels', available: false },
        { id: 'getty', available: true },
      ]),
    ).toEqual(['openverse']);
  });

  it('picks a wide, large photo not used yet in this article', () => {
    const found = [
      photo('tall', 2000, 3000),
      photo('small', 600, 400),
      photo('used', 3000, 2000),
      photo('good', 4000, 2600),
    ];
    expect(lib.pickPhoto(found, new Set(['pexels:used']))?.id).toBe('good');
  });

  it('takes the first unused one when none is wide and large, and nothing when all are used', () => {
    const found = [photo('a', 600, 900), photo('b', null, null)];
    expect(lib.pickPhoto(found, new Set(['pexels:a']))?.id).toBe('b');
    expect(lib.pickPhoto(found, new Set(['pexels:a', 'pexels:b']))).toBeNull();
    expect(lib.pickPhoto([], new Set())).toBeNull();
    // the same id on two sites is two photos
    expect(lib.pickPhoto([photo('a', 2000, 1000, 'pixabay')], new Set(['pexels:a']))?.id).toBe('a');
  });

  it('remembers the choice of AI pictures or free photos, AI by default', () => {
    expect(lib.pictureSource('free')).toBe('free');
    expect(lib.pictureSource('ai')).toBe('ai');
    expect(lib.pictureSource(null)).toBe('ai');
    expect(lib.pictureSource('other')).toBe('ai');
  });

  it('moves to the next site when one fails, and reports no error if a photo is found', async () => {
    const found = await lib.findPhoto(
      ['pexels', 'openverse'],
      async (p) => {
        if (p === 'pexels') throw new Error('down');
        return [photo('a', 2000, 1000, 'openverse')];
      },
      new Set(),
    );
    expect(found.photo.id).toBe('a');
    expect(found.error).toBeNull();
  });

  it('reports the error when no site gives a photo, and none when they are just empty', async () => {
    const down = await lib.findPhoto(
      ['openverse'],
      async () => {
        throw new Error('down');
      },
      new Set(),
    );
    expect(down.photo).toBeNull();
    expect((down.error as Error).message).toBe('down');
    const empty = await lib.findPhoto(['pexels', 'openverse'], async () => [], new Set());
    expect(empty).toEqual({ photo: null, error: null });
  });

  it('writes the credit of a free photo as its caption', () => {
    const ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const out = pictures.placePictures(
      { h1: 'T', introduction: 'Intro.', sections: [], conclusion: '', faq: [] },
      [{ assetId: ID, alt: 'Kitchen', section: null, caption: 'Photo: Ana "A" · Pixabay' }],
    );
    expect(out.introduction).toBe(`Intro.\n\n![Kitchen](media:${ID} "Photo: Ana ”A” · Pixabay")`);
  });
});
