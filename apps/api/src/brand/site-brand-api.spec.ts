import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../app.module';
import { TOKEN_VERIFIER } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { FetchFailedError, UnsafeUrlError } from '../sources/safe-fetch';
import { STORAGE } from '../storage/storage';
import { SITE_FETCH, SiteFetch } from './site-brand.service';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const U_OWNER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const U_VIEWER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);

const HOME = `<!doctype html><html lang="fr"><head>
  <title>Acme Studio | Sites web</title>
  <meta name="description" content="Nous créons des sites.">
  <meta name="theme-color" content="#e11d48">
  <link rel="apple-touch-icon" href="/touch.png">
  <link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/broken.css">
  </head><body><a href="https://instagram.com/acme.studio">ig</a></body></html>`;

let assets: any[];
const files = new Map<string, Buffer>();
let fetcher: SiteFetch;
const calls: string[] = [];

const prismaMock: any = {
  user: { upsert: jest.fn().mockResolvedValue({}) },
  membership: {
    findUnique: jest.fn(async ({ where }: any) => {
      const k = where.userId_organizationId;
      const all = [
        { userId: U_OWNER, organizationId: ORG_A, role: Role.OWNER },
        { userId: U_VIEWER, organizationId: ORG_A, role: Role.VIEWER },
      ];
      return (
        all.find((m) => m.userId === k.userId && m.organizationId === k.organizationId) ?? null
      );
    }),
  },
  mediaAsset: {
    create: jest.fn(async ({ data }: any) => {
      const a = { id: `asset-${assets.length + 1}`, createdAt: new Date(), ...data };
      assets.push(a);
      return a;
    }),
  },
};

const as = (id: string) => `Bearer user:${id}`;

describe('brand kit from a website', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(TOKEN_VERIFIER)
      .useValue({
        verify: async (t: string) => {
          if (!t.startsWith('user:')) throw new UnauthorizedException();
          const id = t.split(':')[1];
          return { id, email: `${id}@x.test` };
        },
      })
      .overrideProvider(STORAGE)
      .useValue({
        put: async (k: string, d: Buffer) => void files.set(k, d),
        get: async (k: string) => files.get(k)!,
        delete: async (k: string) => void files.delete(k),
      })
      .overrideProvider(SITE_FETCH)
      .useValue({
        allowed: (u: string) => fetcher.allowed(u),
        page: (u: string) => fetcher.page(u),
        sheet: (u: string) => fetcher.sheet(u),
        image: (u: string) => fetcher.image(u),
      })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(() => app.close());

  beforeEach(() => {
    assets = [];
    files.clear();
    calls.length = 0;
    fetcher = {
      allowed: async () => true,
      page: async (u) => (
        calls.push(`page ${u}`),
        {
          finalUrl: 'https://acme.example/',
          contentType: 'text/html; charset=utf-8',
          body: HOME,
        }
      ),
      sheet: async (u) => {
        calls.push(`sheet ${u}`);
        if (u.endsWith('broken.css')) throw new FetchFailedError('nope');
        return '.a{color:#0ea5e9}.b{color:#0ea5e9}.c{color:#0b1220}.d{color:#0b1220}';
      },
      image: async (u) => (
        calls.push(`image ${u}`),
        {
          finalUrl: u,
          contentType: 'image/png',
          bytes: new Uint8Array(PNG),
        }
      ),
    };
  });

  const from = (token: string | null, org = ORG_A, url: unknown = 'https://acme.example') => {
    const r = request(app.getHttpServer()).post(
      `/api/organizations/${org}/brand-kits/from-website`,
    );
    return (token ? r.set('Authorization', token) : r).send({ url });
  };
  const logo = (
    token: string | null,
    org = ORG_A,
    url: unknown = 'https://acme.example/touch.png',
  ) => {
    const r = request(app.getHttpServer()).post(`/api/organizations/${org}/brand-kits/import-logo`);
    return (token ? r.set('Authorization', token) : r).send({ url });
  };

  it('suggests a name, colours, logo and social pages from the site', async () => {
    const res = await from(as(U_OWNER)).expect(201);
    expect(res.body).toMatchObject({
      websiteUrl: 'https://acme.example/',
      name: 'Acme Studio',
      description: 'Nous créons des sites.',
      language: 'fr',
      logoUrl: 'https://acme.example/touch.png',
      socials: { instagram: 'https://instagram.com/acme.studio' },
    });
    // The theme colour wins; the style sheet adds a second colour and a dark one.
    expect(res.body.colors).toEqual({
      primary: '#E11D48',
      accent: '#0EA5E9',
      secondary: '#0B1220',
    });
    expect(prismaMock.mediaAsset.create).not.toHaveBeenCalled(); // suggestions never save anything
  });

  it('carries on when a style sheet cannot be read', async () => {
    await from(as(U_OWNER)).expect(201);
    expect(calls.filter((c) => c.startsWith('sheet'))).toHaveLength(2);
  });

  it('refuses people who may not change the brand, and strangers', async () => {
    await from(as(U_VIEWER)).expect(403);
    await logo(as(U_VIEWER)).expect(403);
    await from(null).expect(401);
    await from(as(U_OWNER), ORG_B).expect(404);
    await logo(as(U_OWNER), ORG_B).expect(404);
    expect(calls).toHaveLength(0);
  });

  it('rejects addresses that are not web addresses', async () => {
    await from(as(U_OWNER), ORG_A, 'file:///etc/passwd').expect(400);
    await from(as(U_OWNER), ORG_A, 'not a url').expect(400);
    await from(as(U_OWNER), ORG_A, null).expect(400);
    expect(calls).toHaveLength(0);
  });

  it('explains plainly when the site cannot be used', async () => {
    fetcher.allowed = async () => false;
    const robots = await from(as(U_OWNER)).expect(422);
    expect(robots.body.message).toMatch(/does not allow/i);

    fetcher.allowed = async () => true;
    fetcher.page = async () => {
      throw new UnsafeUrlError('private');
    };
    await from(as(U_OWNER)).expect(400);

    fetcher.page = async () => {
      throw new FetchFailedError('The website returned an error (404)');
    };
    const down = await from(as(U_OWNER)).expect(422);
    expect(down.body.message).toBe('The website returned an error (404)');

    fetcher.page = async () => ({
      finalUrl: 'https://acme.example/',
      contentType: 'application/pdf',
      body: '%PDF',
    });
    await from(as(U_OWNER)).expect(422);
  });

  it('saves the website logo in this organization’s library only', async () => {
    const res = await logo(as(U_OWNER)).expect(201);
    expect(res.body).toMatchObject({ organizationId: ORG_A, mimeType: 'image/png' });
    expect(res.body.filename).toMatch(/^logo.*\.png$/);
    expect(assets).toHaveLength(1);
    expect(files.size).toBe(1);
    expect([...files.keys()][0].startsWith(`${ORG_A}/`)).toBe(true);
  });

  it('does not save something that is not a picture, or an unsafe address', async () => {
    fetcher.image = async (u) => ({
      finalUrl: u,
      contentType: 'image/png',
      bytes: new Uint8Array(Buffer.from('<svg onload=alert(1)>')),
    });
    await logo(as(U_OWNER)).expect(422);

    fetcher.image = async () => {
      throw new UnsafeUrlError('private');
    };
    await logo(as(U_OWNER)).expect(400);
    await logo(as(U_OWNER), ORG_A, 'javascript:alert(1)').expect(400);
    expect(assets).toHaveLength(0);
    expect(files.size).toBe(0);
  });
});
