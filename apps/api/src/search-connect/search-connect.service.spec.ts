import { SearchConnectService } from './search-connect.service';

const KEY = 'abcdef0123456789abcdef0123456789';

function make(answers: Record<string, unknown>) {
  const rows: any[] = [];
  const prisma = {
    searchConnection: {
      upsert: jest.fn(async ({ create }: any) => rows.push(create)),
      findUnique: jest.fn(async ({ where }: any) => {
        const k = where.organizationId_provider;
        return (
          rows.find((r) => r.organizationId === k.organizationId && r.provider === k.provider) ??
          null
        );
      }),
    },
  };
  const secrets = {
    encrypt: (v: object) => `locked:${Buffer.from(JSON.stringify(v)).toString('base64')}`,
    decrypt: (s: string) => JSON.parse(Buffer.from(s.slice(7), 'base64').toString()),
  };
  const fetch = jest.fn(async (url: string) => {
    const name = Object.keys(answers).find((a) => url.includes(a))!;
    const body = answers[name];
    return { ok: !(body as any)?.ErrorCode, json: async () => body } as Response;
  });
  return { service: new SearchConnectService(prisma as any, secrets as any, fetch as any), rows };
}

const sites = {
  d: [
    { Url: 'https://atlas.example/', IsVerified: true },
    { Url: 'https://no.example/', IsVerified: false },
  ],
};

describe('connecting Bing', () => {
  it('keeps the key locked, and reads the searches of that organization only', async () => {
    const { service, rows } = make({
      GetUserSites: sites,
      GetQueryStats: {
        d: [{ Query: 'bread', Clicks: 1, Impressions: 2, AvgImpressionPosition: 3 }],
      },
    });
    expect(await service.connectBing('org1', 'u1', KEY)).toEqual({
      provider: 'bing',
      siteUrl: 'https://atlas.example/',
    });
    expect(rows[0].credentials).not.toContain(KEY);
    expect((await service.searches('org1', 'bing')).rows).toHaveLength(1);
    await expect(service.searches('org2', 'bing')).rejects.toThrow('not connected');
  });

  it('says so when Bing refuses the key or the website is not there', async () => {
    const bad = make({ GetUserSites: { ErrorCode: 3, Message: 'InvalidApiKey' } });
    await expect(bad.service.connectBing('o', 'u', KEY)).rejects.toThrow('refused this key');
    const other = make({ GetUserSites: sites });
    await expect(other.service.connectBing('o', 'u', KEY, 'else.example')).rejects.toThrow(
      'not in this account',
    );
  });
});
