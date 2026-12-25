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

describe('the pages Google shows', () => {
  const env = { ...process.env };
  beforeAll(() => {
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: 'google-client-id',
      GOOGLE_CLIENT_SECRET: 'google-client-secret',
      WEB_ORIGIN: 'https://app.example',
    });
  });
  afterAll(() => {
    process.env = env;
  });

  const connected = (answers: Record<string, unknown>) => {
    const made = make(answers);
    const locked = Buffer.from(JSON.stringify({ refreshToken: 'long' })).toString('base64');
    made.rows.push({
      organizationId: 'o',
      provider: 'google',
      siteUrl: 'sc-domain:atlas.example',
      createdById: 'u',
      credentials: 'locked:' + locked,
    });
    return made;
  };
  const page = { keys: ['https://atlas.example/blog/a'], clicks: 2, impressions: 50, position: 4 };

  it('asks for the last 28 days and the 28 before, and answers with both', async () => {
    const { service } = connected({
      'oauth2.googleapis.com': { access_token: 'short' },
      searchAnalytics: { rows: [page] },
    });
    const out = await service.pages('o');
    expect(out.siteUrl).toBe('sc-domain:atlas.example');
    expect(out.now).toEqual([{ page: page.keys[0], clicks: 2, impressions: 50, position: 4 }]);
    expect(out.before).toHaveLength(1);
  });

  it('works only for a connected organization', async () => {
    const { service } = connected({ 'oauth2.googleapis.com': { access_token: 's' } });
    await expect(service.pages('other')).rejects.toThrow('not connected');
  });
});
