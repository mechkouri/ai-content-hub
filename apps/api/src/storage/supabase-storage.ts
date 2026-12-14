import { Logger, OnModuleInit } from '@nestjs/common';
import { Env, loadEnv } from '../config/env';
import { LocalStorageProvider, StorageProvider } from './storage';

type FetchFn = typeof fetch;

const TIMEOUT_MS = 30_000;

/**
 * Files in a PRIVATE Supabase Storage bucket, through its REST API. Needed on hosts whose disk is erased at
 * every restart. Only this server holds the service key; the browser gets files through the API, which
 * checks who may see them.
 */
export class SupabaseStorageProvider implements StorageProvider, OnModuleInit {
  private readonly base: string;

  constructor(
    private readonly cfg: { url: string; serviceKey: string; bucket: string },
    private readonly fetchFn: FetchFn = fetch,
  ) {
    this.base = `${cfg.url.replace(/\/+$/, '')}/storage/v1`;
  }

  /** Fails the start rather than losing uploads later, or keeping private files in a public bucket. */
  async onModuleInit() {
    const res = await this.request(`${this.base}/bucket/${this.cfg.bucket}`, {});
    if (!res.ok) {
      throw new Error(
        `Storage bucket "${this.cfg.bucket}" cannot be read (${res.status}). Create it in Supabase and check the service key.`,
      );
    }
    const info = (await res.json()) as { public?: boolean };
    if (info.public !== false) {
      throw new Error(
        `Storage bucket "${this.cfg.bucket}" is public. Files need a private bucket.`,
      );
    }
  }

  async put(key: string, data: Buffer) {
    const res = await this.request(this.object(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' },
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`File storage refused the upload (${res.status})`);
  }

  async get(key: string) {
    const res = await this.request(this.object(key), {});
    if (!res.ok) throw new Error(`File storage could not return the file (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string) {
    const res = await this.request(this.object(key), { method: 'DELETE' });
    if (res.ok || res.status === 404) return;
    // Supabase answers 400 with "not_found" for a file that is already gone.
    if (res.status === 400 && (await res.text()).includes('not_found')) return;
    throw new Error(`File storage could not delete the file (${res.status})`);
  }

  private object(key: string) {
    // Only keys this server builds reach here, but never let one climb out of the bucket.
    if (!/^[A-Za-z0-9_-][A-Za-z0-9/_.-]*$/.test(key) || key.includes('..')) {
      throw new Error('Invalid storage key');
    }
    return `${this.base}/object/${this.cfg.bucket}/${key}`;
  }

  private async request(
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: RequestInit['body'] },
  ) {
    return this.fetchFn(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.cfg.serviceKey}`,
        apikey: this.cfg.serviceKey,
        ...init.headers,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}

/** Supabase when a private bucket is named (STORAGE_BUCKET), otherwise the local disk. */
export function createStorage(env: Env = loadEnv()): StorageProvider {
  const bucket = env.STORAGE_BUCKET;
  if (!bucket) {
    if (env.NODE_ENV === 'production') {
      new Logger('Storage').warn(
        'Files are kept on the local disk. If this host erases its disk, set STORAGE_BUCKET.',
      );
    }
    return new LocalStorageProvider();
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('STORAGE_BUCKET needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  }
  if (bucket === env.PUBLIC_MEDIA_BUCKET) {
    throw new Error('STORAGE_BUCKET must not be the public media bucket: files would be public');
  }
  return new SupabaseStorageProvider({
    url: env.SUPABASE_URL,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    bucket,
  });
}
