import { loadEnv } from './config/env';
import { LocalStorageProvider } from './storage/storage';
import { createStorage, SupabaseStorageProvider } from './storage/supabase-storage';

const cfg = {
  url: 'https://proj.supabase.co/',
  serviceKey: 'service-key-for-tests-only',
  bucket: 'private-files',
};
const base = 'https://proj.supabase.co/storage/v1';

function fake(...replies: { status: number; body?: string }[]) {
  const fetchFn = jest.fn(async () => {
    const reply = replies.shift() ?? { status: 200 };
    return new Response(reply.body ?? '', { status: reply.status });
  });
  return { fetchFn, store: new SupabaseStorageProvider(cfg, fetchFn as unknown as typeof fetch) };
}

const call = (fetchFn: jest.Mock, i = 0) => fetchFn.mock.calls[i] as unknown as [string, any];

describe('file storage in Supabase', () => {
  it('uploads with the service key, replacing a file of the same name', async () => {
    const { fetchFn, store } = fake();
    await store.put('org-1/sources/a.pdf', Buffer.from('hello'));
    const [url, init] = call(fetchFn);
    expect(url).toBe(`${base}/object/private-files/org-1/sources/a.pdf`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(`Bearer ${cfg.serviceKey}`);
    expect(init.headers['x-upsert']).toBe('true');
    expect(Buffer.from(init.body).toString()).toBe('hello');
  });

  it('downloads the bytes', async () => {
    const { fetchFn, store } = fake({ status: 200, body: 'picture' });
    expect((await store.get('org-1/a.png')).toString()).toBe('picture');
    expect(call(fetchFn)[0]).toBe(`${base}/object/private-files/org-1/a.png`);
  });

  it('fails loudly when an upload or a download is refused, without leaking the key', async () => {
    const { store } = fake({ status: 403 }, { status: 500 });
    await expect(store.put('org-1/a.png', Buffer.from('x'))).rejects.toThrow('(403)');
    const error = await store.get('org-1/a.png').catch((e: Error) => e);
    expect(String(error)).toContain('(500)');
    expect(String(error)).not.toContain(cfg.serviceKey);
  });

  it('deletes, and treats an already missing file as deleted', async () => {
    const { fetchFn, store } = fake(
      { status: 200 },
      { status: 400, body: '{"statusCode":"404","error":"not_found"}' },
      { status: 403 },
    );
    await store.delete('org-1/a.png');
    expect(call(fetchFn)[1].method).toBe('DELETE');
    await expect(store.delete('org-1/a.png')).resolves.toBeUndefined();
    await expect(store.delete('org-1/a.png')).rejects.toThrow('(403)');
  });

  it('refuses a name that could leave the bucket', async () => {
    const { fetchFn, store } = fake();
    for (const key of ['../other/a.png', 'org/../../a', '/a', 'a?x=1', '']) {
      await expect(store.get(key)).rejects.toThrow('Invalid storage key');
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('only starts with a bucket that exists and is private', async () => {
    const ok = fake({ status: 200, body: '{"public":false}' });
    await expect(ok.store.onModuleInit()).resolves.toBeUndefined();
    expect(call(ok.fetchFn)[0]).toBe(`${base}/bucket/private-files`);
    await expect(
      fake({ status: 200, body: '{"public":true}' }).store.onModuleInit(),
    ).rejects.toThrow('public');
    await expect(fake({ status: 404 }).store.onModuleInit()).rejects.toThrow('private-files');
  });
});

describe('choosing where files are kept', () => {
  const env = (extra: Record<string, string>) => loadEnv(extra as NodeJS.ProcessEnv);
  const supabase = {
    SUPABASE_URL: cfg.url,
    SUPABASE_SERVICE_ROLE_KEY: cfg.serviceKey,
  };

  it('stays on the local disk unless a bucket is named', () => {
    expect(createStorage(env({}))).toBeInstanceOf(LocalStorageProvider);
    // Supabase keys alone are there for Instagram and must not move private files.
    expect(createStorage(env(supabase))).toBeInstanceOf(LocalStorageProvider);
    expect(createStorage(env({ ...supabase, STORAGE_BUCKET: 'private-files' }))).toBeInstanceOf(
      SupabaseStorageProvider,
    );
  });

  it('refuses a half setup and the public Instagram bucket', () => {
    expect(() => createStorage(env({ STORAGE_BUCKET: 'private-files' }))).toThrow('SUPABASE_URL');
    expect(() => createStorage(env({ ...supabase, STORAGE_BUCKET: 'public-media' }))).toThrow(
      'public',
    );
  });

  it('listens on the port a host provides', () => {
    expect(env({ PORT: '10000' }).API_PORT).toBe(10000);
    expect(env({ PORT: '10000', API_PORT: '4000' }).API_PORT).toBe(4000);
    expect(env({}).API_PORT).toBe(4000);
  });
});
