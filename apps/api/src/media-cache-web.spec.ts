export {};
const lib = require('../../web/src/lib/media-cache') as {
  createMediaCache: (
    load: (path: string) => Promise<Blob>,
    makeUrl: (b: Blob) => string,
    revoke: (url: string) => void,
    max?: number,
  ) => { get: (path: string) => Promise<string> };
};
const calendar = require('../../web/src/lib/calendar-table') as {
  localIsoDate: (d: Date) => string;
};
const { en } = require('../../web/src/lib/i18n/messages') as { en: Record<string, string> };

describe('pictures kept in memory', () => {
  const setup = (max?: number) => {
    let n = 0;
    const load = jest.fn(async () => new Blob(['x']));
    const revoke = jest.fn();
    const cache = lib.createMediaCache(load, () => `blob:${++n}`, revoke, max);
    return { cache, load, revoke };
  };

  it('downloads each picture once, even when asked twice at the same time', async () => {
    const { cache, load } = setup();
    const [a, b] = await Promise.all([cache.get('/p1'), cache.get('/p1')]);
    expect(a).toBe(b);
    expect(await cache.get('/p1')).toBe(a);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failure', async () => {
    const { cache, load } = setup();
    load.mockRejectedValueOnce(new Error('offline'));
    await expect(cache.get('/p1')).rejects.toThrow('offline');
    await expect(cache.get('/p1')).resolves.toBe('blob:1');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('forgets the oldest picture when full, and frees its memory', async () => {
    const { cache, load, revoke } = setup(2);
    await cache.get('/p1');
    await cache.get('/p2');
    await cache.get('/p1');
    await cache.get('/p3');
    expect(revoke).toHaveBeenCalledWith('blob:2');
    await cache.get('/p1');
    expect(load).toHaveBeenCalledTimes(3);
  });
});

describe('small fixes', () => {
  it('uses the local day, not the UTC one', () => {
    expect(calendar.localIsoDate(new Date(2026, 11, 9, 0, 30))).toBe('2026-12-09');
    expect(calendar.localIsoDate(new Date(2026, 11, 8, 23, 59))).toBe('2026-12-08');
  });

  it('translates a picture that cannot be shown', () => {
    expect(en['common.unavailable']).toBe('Picture unavailable');
  });
});
