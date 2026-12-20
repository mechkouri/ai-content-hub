import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../app.module';
import { TOKEN_VERIFIER } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE } from '../storage/storage';
import { ACCOUNT_REMOVER } from './account-remover';

const ORG_SOLO = '11111111-1111-4111-8111-111111111111';
const ORG_SHARED = '22222222-2222-4222-8222-222222222222';
const ORG_TEAM = '33333333-3333-4333-8333-333333333333';
const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EMAIL = 'me@x.test';

type M = { id: string; userId: string; organizationId: string; role: Role };
let memberships: M[];
let orgs: { id: string; name: string }[];
let userRows: { id: string }[];

const prismaMock = {
  user: {
    upsert: jest.fn().mockResolvedValue({}),
    findUnique: jest.fn(async ({ where }: any) =>
      userRows.some((u) => u.id === where.id) ? { id: where.id, email: EMAIL, name: 'Me' } : null,
    ),
    delete: jest.fn(async ({ where }: any) => {
      userRows = userRows.filter((u) => u.id !== where.id);
      memberships = memberships.filter((m) => m.userId !== where.id);
    }),
  },
  membership: {
    findMany: jest.fn(async ({ where }: any) =>
      memberships
        .filter((m) => m.userId === where.userId)
        .map((m) => ({ ...m, organization: orgs.find((o) => o.id === m.organizationId) })),
    ),
    count: jest.fn(
      async ({ where }: any) =>
        memberships.filter(
          (m) =>
            m.organizationId === where.organizationId &&
            m.userId !== where.userId.not &&
            (!where.role || m.role === where.role),
        ).length,
    ),
  },
  organization: {
    findUnique: jest.fn(async ({ where }: any) => orgs.find((o) => o.id === where.id) ?? null),
    delete: jest.fn(async ({ where }: any) => {
      orgs = orgs.filter((o) => o.id !== where.id);
      memberships = memberships.filter((m) => m.organizationId !== where.id);
    }),
  },
  mediaAsset: { findMany: jest.fn(async () => []) },
  source: { findMany: jest.fn(async () => []) },
};
const remover = { available: jest.fn(() => true), remove: jest.fn(async () => {}) };
const storageMock = { put: jest.fn(), get: jest.fn(), delete: jest.fn(async () => {}) };
const as = `Bearer user:${ME}:${EMAIL}`;

describe('deleting your own account', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE)
      .useValue(storageMock)
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(ACCOUNT_REMOVER)
      .useValue(remover)
      .overrideProvider(TOKEN_VERIFIER)
      .useValue({
        verify: async (t: string) => {
          const [, id, email] = t.split(':');
          return { id, email };
        },
      })
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    remover.available.mockReturnValue(true);
    userRows = [{ id: ME }];
    orgs = [
      { id: ORG_SOLO, name: 'Solo' },
      { id: ORG_SHARED, name: 'Shared' },
      { id: ORG_TEAM, name: 'Team' },
    ];
    memberships = [
      { id: 'm1', userId: ME, organizationId: ORG_SOLO, role: Role.OWNER },
      { id: 'm2', userId: ME, organizationId: ORG_TEAM, role: Role.EDITOR },
      { id: 'm3', userId: OTHER, organizationId: ORG_TEAM, role: Role.OWNER },
    ];
  });

  const del = (confirmEmail: string) =>
    request(app.getHttpServer()).delete('/api/me').set('Authorization', as).send({ confirmEmail });

  it('needs the email typed exactly, and touches nothing otherwise', async () => {
    await del('someone@else.test').expect(400);
    await request(app.getHttpServer())
      .delete('/api/me')
      .set('Authorization', as)
      .send({})
      .expect(400);
    expect(prismaMock.organization.delete).not.toHaveBeenCalled();
    expect(remover.remove).not.toHaveBeenCalled();
  });

  it('deletes the workspaces only you are in, leaves the shared ones, and removes the login', async () => {
    await del(' ME@x.test ').expect(200);
    expect(orgs.map((o) => o.id)).toEqual([ORG_SHARED, ORG_TEAM]);
    expect(memberships.map((m) => m.userId)).toEqual([OTHER]); // only the teammate is left
    expect(userRows).toEqual([]);
    expect(remover.remove).toHaveBeenCalledWith(ME);
  });

  it('refuses while you are the only owner of a workspace that has other people', async () => {
    memberships.push(
      { id: 'm4', userId: ME, organizationId: ORG_SHARED, role: Role.OWNER },
      { id: 'm5', userId: OTHER, organizationId: ORG_SHARED, role: Role.VIEWER },
    );
    const res = await del(EMAIL).expect(409);
    expect(res.body.organizations).toEqual(['Shared']);
    // nothing was deleted, not even the solo workspace
    expect(orgs).toHaveLength(3);
    expect(userRows).toHaveLength(1);
    expect(remover.remove).not.toHaveBeenCalled();
  });

  it('allows leaving a shared workspace that has another owner', async () => {
    memberships.push(
      { id: 'm4', userId: ME, organizationId: ORG_SHARED, role: Role.OWNER },
      { id: 'm5', userId: OTHER, organizationId: ORG_SHARED, role: Role.OWNER },
    );
    await del(EMAIL).expect(200);
    expect(orgs.map((o) => o.id)).toContain(ORG_SHARED);
  });

  it('stops before deleting anything when the login cannot be removed on this server', async () => {
    remover.available.mockReturnValue(false);
    await del(EMAIL).expect(503);
    expect(orgs).toHaveLength(3);
    expect(userRows).toHaveLength(1);
  });
});
