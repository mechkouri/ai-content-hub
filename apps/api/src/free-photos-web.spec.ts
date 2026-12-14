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
  takePhoto: (
    order: string[],
    words: string,
    search: (p: string, q: string) => Promise<any[]>,
    save: (photo: any) => Promise<string>,
    used: Set<string>,
  ) => Promise<{ photo: any; saved?: string; error: unknown }>;
  shorterSearches: (words: string) => string[];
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

  const big = (id: string, provider = 'openverse') => photo(id, 2000, 1000, provider);
  const keep = async (p: { id: string }) => `saved-${p.id}`;

  it('tries a shorter search, but never a single vague word', () => {
    expect(lib.shorterSearches('commercial kitchen cleaning')).toEqual([
      'commercial kitchen cleaning',
      'commercial kitchen',
    ]);
    expect(lib.shorterSearches('a big old bakery oven door')).toEqual([
      'a big old bakery oven door',
      'a big',
    ]);
    expect(lib.shorterSearches('kitchen')).toEqual(['kitchen']);
  });

  it('moves to the next site when one fails, and reports no error if a photo is saved', async () => {
    const found = await lib.takePhoto(
      ['pexels', 'openverse'],
      'kitchen',
      async (p) => {
        if (p === 'pexels') throw new Error('down');
        return [big('a')];
      },
      keep,
      new Set(),
    );
    expect(found).toMatchObject({ saved: 'saved-a', error: null });
  });

  it('searches with fewer words when nothing is found', async () => {
    const asked: string[] = [];
    const found = await lib.takePhoto(
      ['openverse'],
      'commercial kitchen cleaning',
      async (_p, q) => {
        asked.push(q);
        return q === 'commercial kitchen' ? [big('c')] : [];
      },
      keep,
      new Set(),
    );
    expect(found.saved).toBe('saved-c');
    expect(asked).toEqual(['commercial kitchen cleaning', 'commercial kitchen']);
  });

  it('takes the next photo when one cannot be saved, at most twice per site', async () => {
    const used = new Set<string>();
    const found = await lib.takePhoto(
      ['openverse'],
      'kitchen',
      async () => [big('a'), big('b')],
      async (p) => {
        if (p.id === 'a') throw new Error('too large');
        return 'saved';
      },
      used,
    );
    expect(found.photo.id).toBe('b');
    expect([...used]).toEqual(['openverse:a', 'openverse:b']);

    let tries = 0;
    const none = await lib.takePhoto(
      ['openverse'],
      'kitchen',
      async () => [big('1'), big('2'), big('3'), big('4'), big('5')],
      async () => {
        tries++;
        throw new Error('too large');
      },
      new Set(),
    );
    expect(tries).toBe(2);
    expect(none.photo).toBeNull();
    expect((none.error as Error).message).toBe('too large');
  });

  it('moves to the next site when one keeps refusing downloads', async () => {
    const found = await lib.takePhoto(
      ['pixabay', 'openverse'],
      'commercial kitchen cleaning',
      async (provider) => ['1', '2', '3'].map((id) => ({ ...big(provider + id), provider })),
      async (p) => {
        if (p.provider === 'pixabay') throw new Error('refused');
        return 'saved';
      },
      new Set(),
    );
    expect(found.photo.id).toBe('openverse1');
    expect(found.error).toBeNull();
  });

  it('reports no error when the sites just have nothing', async () => {
    const empty = await lib.takePhoto(
      ['pexels', 'openverse'],
      'x y',
      async () => [],
      keep,
      new Set(),
    );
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
