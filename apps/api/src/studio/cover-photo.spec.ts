import { chooseCover, ImagesService } from './images.service';

const photo = (over: Record<string, unknown> = {}): any => ({
  id: 'p1',
  provider: 'pixabay',
  title: 'laptop',
  thumbnail: 'https://x/t.jpg',
  imageUrl: 'https://x/p1.jpg',
  width: 1920,
  height: 1080,
  creator: 'Ann',
  license: 'Pixabay licence',
  sourceUrl: 'https://x',
  creditRequired: false,
  credit: 'Photo: Ann',
  alt: 'laptop on a desk',
  ...over,
});

describe('choosing a free photo for a cover', () => {
  it('takes a wide, large photo that needs no credit', () => {
    expect(chooseCover([photo()])?.id).toBe('p1');
  });

  it('skips photos that ask for a credit, portraits, and small photos', () => {
    expect(chooseCover([photo({ creditRequired: true })])).toBeNull();
    expect(chooseCover([photo({ width: 1000, height: 1600 })])).toBeNull();
    expect(chooseCover([photo({ width: 640, height: 360 })])).toBeNull();
    expect(chooseCover([])).toBeNull();
  });

  it('prefers the largest of the good ones', () => {
    const best = chooseCover([photo({ id: 'a', width: 1400, height: 800 }), photo({ id: 'b' })]);
    expect(best?.id).toBe('b');
  });
});

function make(over: { providers?: any[]; search?: any; words?: any } = {}) {
  const piece = {
    id: 'c1',
    kind: 'ARTICLE',
    language: 'fr',
    approvalStatus: 'DRAFT',
    content: {
      featuredImageBrief: 'Un entrepreneur devant son ordinateur',
      imageAltText: 'Alt du modèle',
    },
  };
  const created: any[] = [];
  const prisma: any = {
    contentPiece: { findFirst: jest.fn().mockResolvedValue(piece) },
    mediaAsset: { findFirst: jest.fn().mockResolvedValue({ id: 'asset1' }) },
    contentImage: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn(async () => created),
      create: jest.fn(async ({ data }: any) => created.push(data)),
    },
  };
  const media = { upload: jest.fn().mockResolvedValue({ id: 'asset-ai' }) };
  const ai = {
    generateImage: jest.fn().mockResolvedValue({ data: Buffer.from('x'), mimeType: 'image/png' }),
  };
  const approvals = { invalidateAfterEdit: jest.fn() };
  const stock = {
    providers: jest.fn(
      () =>
        over.providers ?? [
          { id: 'openverse', available: true },
          { id: 'pexels', available: false },
          { id: 'pixabay', available: true },
        ],
    ),
    search: over.search ?? jest.fn().mockResolvedValue([photo()]),
    import: jest.fn().mockResolvedValue({ asset: { id: 'asset1' } }),
  };
  const words = {
    words:
      over.words ??
      jest.fn().mockResolvedValue({
        queries: ['entrepreneur laptop'],
        alts: ['Un entrepreneur devant un ordinateur'],
      }),
  };
  const svc = new ImagesService(
    prisma,
    media as any,
    ai as any,
    approvals as any,
    stock as any,
    words as any,
  );
  return { svc, stock, words, ai, created, prisma };
}

describe('a cover from free photos, with the AI as the last resort', () => {
  it('searches Pixabay first and attaches the photo with the description of the searched scene', async () => {
    const { svc, stock, ai, created } = make();
    const res = await svc.cover('org1', 'c1', 'u1');
    expect(res).toBe('photo');
    expect(stock.search).toHaveBeenCalledWith('pixabay', 'entrepreneur laptop');
    expect(stock.import).toHaveBeenCalledWith('org1', 'u1', {
      imageUrl: 'https://x/p1.jpg',
      title: 'entrepreneur laptop',
    });
    expect(created[0].altText).toBe('Un entrepreneur devant un ordinateur');
    expect(ai.generateImage).not.toHaveBeenCalled();
  });

  it('goes to the next source when one finds nothing or fails', async () => {
    const search = jest
      .fn()
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValueOnce([photo({ id: 'o1', provider: 'openverse' })]);
    const { svc, stock } = make({ search });
    expect(await svc.cover('org1', 'c1', 'u1')).toBe('photo');
    expect(stock.search.mock.calls.map((c: any[]) => c[0])).toEqual(['pixabay', 'openverse']);
  });

  it('draws one with the AI when no free photo fits', async () => {
    const { svc, ai } = make({ search: jest.fn().mockResolvedValue([]) });
    expect(await svc.cover('org1', 'c1', 'u1')).toBe('ai');
    expect(ai.generateImage).toHaveBeenCalledTimes(1);
  });

  it('draws one with the AI when the photo cannot be downloaded', async () => {
    const { svc, stock, ai } = make();
    stock.import.mockRejectedValue(new Error('That picture could not be downloaded'));
    expect(await svc.cover('org1', 'c1', 'u1')).toBe('ai');
    expect(ai.generateImage).toHaveBeenCalledTimes(1);
  });

  it('still works when the photo services are not there', async () => {
    const { svc, ai } = make();
    (svc as any).stock = undefined;
    expect(await svc.cover('org1', 'c1', 'u1')).toBe('ai');
    expect(ai.generateImage).toHaveBeenCalledTimes(1);
  });
});
