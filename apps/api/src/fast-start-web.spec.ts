export {};

// The web app has no test runner of its own, so its pure helpers are tested here.
const cache = require('../../web/src/lib/org-cache');
const slow = require('../../web/src/lib/slow-requests');

const list = [{ id: 'm1', role: 'OWNER', organizationId: 'o1', organization: { name: 'Atlas' } }];

describe('remembering the workspaces between visits', () => {
  it('gives the list back only to the same person', () => {
    const raw = cache.writeOrgCache('u1', list);
    expect(cache.readOrgCache(raw, 'u1')).toEqual(list);
    expect(cache.readOrgCache(raw, 'u2')).toBeNull();
  });

  it('ignores nothing, broken text and an empty list', () => {
    for (const raw of [null, '{oops', '{"user":"u1","list":[]}', '{"user":"u1","list":[{}]}']) {
      expect(cache.readOrgCache(raw, 'u1')).toBeNull();
    }
  });
});

describe('saying that the server is slow to answer', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('speaks up only while a request has been waiting too long', async () => {
    const seen: boolean[] = [];
    const stop = slow.onSlow((v: boolean) => seen.push(v));
    let finish!: () => void;
    const request = slow.watch(new Promise<void>((r) => (finish = r)));
    jest.advanceTimersByTime(slow.SLOW_AFTER_MS - 1);
    expect(seen).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(seen).toEqual([true]);
    finish();
    await request;
    expect(seen).toEqual([true, false]);
    stop();
  });

  it('stays quiet for a quick request, even a failing one', async () => {
    const seen: boolean[] = [];
    const stop = slow.onSlow((v: boolean) => seen.push(v));
    await expect(slow.watch(Promise.reject(new Error('no')))).rejects.toThrow('no');
    jest.advanceTimersByTime(slow.SLOW_AFTER_MS * 2);
    expect(seen).toEqual([]);
    stop();
  });
});
