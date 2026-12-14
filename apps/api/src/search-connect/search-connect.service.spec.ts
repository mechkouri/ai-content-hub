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

describe('connecting Bing with one button', () => {
  const env = { ...process.env };
  beforeAll(() => {
    Object.assign(process.env, {
      BING_CLIENT_ID: 'bing-client-id',
      BING_CLIENT_SECRET: 'bing-client-secret',
      WEB_ORIGIN: 'https://app.example',
    });
  });
  afterAll(() => {
    process.env = env;
  });

  const answers = {
    'oauth/token': { access_token: 'short', refresh_token: 'long' },
    GetUserSites: sites,
    GetQueryStats: {
      d: [{ Query: 'bread', Clicks: 1, Impressions: 2, AvgImpressionPosition: 3 }],
    },
  };

  it('asks only to read, and comes back to the app', () => {
    const url = new URL(make({}).service.signInStart('o', 'u', 'bing').url);
    expect(url.host).toBe('www.bing.com');
    expect(url.searchParams.get('scope')).toBe('webmaster.read');
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.example/seo');
  });

  it('keeps the long token locked and reads with the short one', async () => {
    const { service, rows } = make(answers);
    const state = new URL(service.signInStart('o', 'u', 'bing').url).searchParams.get('state')!;
    expect(await service.signInFinish('o', 'u', 'bing', 'code', state)).toEqual({
      provider: 'bing',
      siteUrl: 'https://atlas.example/',
    });
    expect(rows[0].credentials).not.toContain('long');
    expect((await service.searches('o', 'bing')).rows).toHaveLength(1);
  });

  it('refuses a sign-in started by someone else or for another engine', async () => {
    const { service } = make(answers);
    const state = new URL(service.signInStart('o', 'u', 'bing').url).searchParams.get('state')!;
    await expect(service.signInFinish('o', 'other', 'bing', 'code', state)).rejects.toThrow(
      'expired',
    );
    await expect(service.signInFinish('o', 'u', 'google', 'code', state)).rejects.toThrow(
      'expired',
    );
  });
});
