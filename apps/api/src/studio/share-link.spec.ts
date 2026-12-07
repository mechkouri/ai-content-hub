import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { MediaService } from '../brand/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { SharedController } from './shared.controller';
import { ShareService } from './share.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const PIC = '33333333-3333-4333-8333-333333333333';
const UNUSED = '44444444-4444-4444-8444-444444444444';

let rows: any[];
const prisma = {
  contentPiece: {
    findFirst: async ({ where }: any) =>
      rows.find((r) => r.id === where.id && r.organizationId === where.organizationId) ?? null,
    findUnique: async ({ where }: any) =>
      rows.find((r) => r.shareToken === where.shareToken) ?? null,
    update: async ({ where, data }: any) =>
      Object.assign(
        rows.find((r) => r.id === where.id),
        data,
      ),
  },
};
const media = {
  content: jest.fn(async () => ({
    asset: { mimeType: 'image/png' },
    data: Buffer.from('png-bytes'),
  })),
};

describe('sharing a finished article with a link', () => {
  let app: INestApplication;
  let service: ShareService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SharedController],
      providers: [
        ShareService,
        { provide: PrismaService, useValue: prisma },
        { provide: MediaService, useValue: media },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    service = app.get(ShareService);
  });
  afterAll(() => app.close());

  beforeEach(() => {
    media.content.mockClear();
    rows = [
      {
        id: 'a1',
        organizationId: ORG,
        kind: 'ARTICLE',
        language: 'fr',
        shareToken: null,
        warnings: [{ value: 'private note' }],
        content: {
          h1: 'Titre',
          excerpt: 'Court',
          introduction: `Intro\n\n![photo](media:${PIC})`,
          sections: [{ heading: 'A', body: 'Texte' }],
          conclusion: 'Fin',
          faq: [],
          featuredImageBrief: 'internal brief',
        },
      },
      { id: 'p1', organizationId: ORG, kind: 'INSTAGRAM', shareToken: null, content: {} },
    ];
  });

  const read = (token: string) => request(app.getHttpServer()).get(`/shared/${token}`);

  it('gives an unguessable link that anyone can read, with only what a reader needs', async () => {
    const { shareToken } = await service.enable(ORG, 'a1');
    expect(shareToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect((await service.enable(ORG, 'a1')).shareToken).toBe(shareToken);

    const res = await read(shareToken).expect(200);
    expect(res.body).toEqual({
      language: 'fr',
      content: {
        h1: 'Titre',
        excerpt: 'Court',
        introduction: rows[0].content.introduction,
        sections: [{ heading: 'A', body: 'Texte' }],
        conclusion: 'Fin',
        faq: [],
      },
    });
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('stops working once switched off, and a new link is different', async () => {
    const first = (await service.enable(ORG, 'a1')).shareToken;
    await service.disable(ORG, 'a1');
    await read(first).expect(404);
    expect((await service.enable(ORG, 'a1')).shareToken).not.toBe(first);
  });

  it('serves only the pictures written in that article', async () => {
    const { shareToken } = await service.enable(ORG, 'a1');
    const res = await read(`${shareToken}/pictures/${PIC}`).expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(media.content).toHaveBeenCalledWith(ORG, PIC);
    await read(`${shareToken}/pictures/${UNUSED}`).expect(404);
    await read(`${shareToken}/pictures/not-an-id`).expect(404);
    expect(media.content).toHaveBeenCalledTimes(1);
  });

  it('refuses other organizations, other kinds of content and made-up links', async () => {
    await expect(service.enable(OTHER, 'a1')).rejects.toMatchObject({ status: 404 });
    await expect(service.disable(OTHER, 'a1')).rejects.toMatchObject({ status: 404 });
    await expect(service.enable(ORG, 'p1')).rejects.toMatchObject({ status: 400 });
    await read('x'.repeat(32)).expect(404);
    await read('short').expect(404);
  });
});
