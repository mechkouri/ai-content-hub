import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  STORAGE_DIR: z.string().min(1).default('.storage'),
  // A PRIVATE Supabase Storage bucket for uploaded files. Unset keeps them in STORAGE_DIR on the local disk.
  STORAGE_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{1,62}$/)
    .optional(),
  // AI providers (server-side only). Everything here is optional; features report "not configured".
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  OPENROUTER_DEFAULT_MODEL: z.string().min(1).default('openrouter/free'),
  CLOUDFLARE_IMAGE_WORKER_URL: z.string().url().optional(),
  CLOUDFLARE_IMAGE_WORKER_TOKEN: z.string().min(1).optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().min(1).optional(),
  CLOUDFLARE_API_TOKEN: z.string().min(1).optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).default(60_000),
  AI_RETRY_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(2),
  AI_RATE_PER_MINUTE: z.coerce.number().int().min(1).default(20),
  AI_DAILY_TEXT_LIMIT: z.coerce.number().int().min(0).default(200),
  AI_MONTHLY_TEXT_LIMIT: z.coerce.number().int().min(0).default(3000),
  AI_DAILY_IMAGE_LIMIT: z.coerce.number().int().min(0).default(30),
  AI_MONTHLY_IMAGE_LIMIT: z.coerce.number().int().min(0).default(300),
  // 32 random bytes, base64. Encrypts channel logins (e.g. WordPress application passwords) at rest.
  ENCRYPTION_KEY: z.string().min(40).optional(),
  // LinkedIn versions its API by month and retires old ones after about a year. Update when LinkedIn says so.
  LINKEDIN_API_VERSION: z
    .string()
    .regex(/^\d{6}$/)
    .default('202601'),
  // Background publishing. Set PUBLISH_WORKER=off to stop this process from posting (e.g. on a replica).
  PUBLISH_WORKER: z.enum(['on', 'off']).default('on'),
  // Requests allowed per client address per minute (0 turns the limit off). Set TRUST_PROXY=true only when the
  // API runs behind a reverse proxy that sets X-Forwarded-For.
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(0).default(1500),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  PUBLISH_POLL_SECONDS: z.coerce.number().int().min(5).max(3600).default(30),
  // Public picture storage. Instagram only accepts pictures it can download from a public web address,
  // so posts are uploaded here for a moment, then removed. Needs a PUBLIC Supabase Storage bucket.
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  PUBLIC_MEDIA_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{1,62}$/)
    .default('public-media'),
  // Free picture search. Openverse needs no key; add a free Pexels key (pexels.com/api) to search Pexels too.
  // Sign-in to read a client's Google Search Console (Google Cloud → OAuth client, web application).
  GOOGLE_CLIENT_ID: z.string().min(10).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(10).optional(),
  // The same for Bing (Bing Webmaster Tools → Settings → API access → OAuth client).
  BING_CLIENT_ID: z.string().min(10).optional(),
  BING_CLIENT_SECRET: z.string().min(10).optional(),
  PEXELS_API_KEY: z.string().min(10).optional(),
  PIXABAY_API_KEY: z.string().min(10).optional(),
  SUPABASE_JWT_SECRET: z.string().min(1).optional(),
  SUPABASE_JWKS_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // `KEY=` lines in .env arrive as empty strings; treat them as unset.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  // Hosting services say which port to use through PORT.
  cleaned.API_PORT ??= cleaned.PORT;
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
  }
  return parsed.data;
}
