import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { SecretsService } from '../channels/secrets.service';
import { loadEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { bingRows, googlePages, googleRows, pickSite, PageRow, SearchRow } from './engines';

export const SEARCH_FETCH = Symbol('SEARCH_FETCH');
export type SearchProvider = 'google' | 'bing';

const BING = 'https://ssl.bing.com/webmaster/api.svc/json';
/** The address Microsoft shows for calls made after signing in. */
const BING_SIGNED = 'https://www.bing.com/webmaster/api.svc/json';
const GOOGLE_API = 'https://www.googleapis.com/webmasters/v3';
/** Where each engine signs a person in. Only reading is asked for. */
const SIGN_IN: Record<
  'google' | 'bing',
  { page: string; token: string; scope: string; extra: Record<string, string> }
> = {
  google: {
    page: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/webmasters.readonly',
    extra: { access_type: 'offline', prompt: 'consent' },
  },
  bing: {
    page: 'https://www.bing.com/webmasters/oauth/authorize',
    token: 'https://www.bing.com/webmasters/oauth/token',
    scope: 'webmaster.read',
    extra: {},
  },
};
/** How long a person has to finish signing in at Google. */
const SIGN_IN_MS = 15 * 60 * 1000;
const DAYS = 90;
/** Rank tracking compares two stretches of this many days. */
const WINDOW = 28;

@Injectable()
export class SearchConnectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    @Inject(SEARCH_FETCH) private readonly http: typeof fetch,
  ) {}

  /** The sign-in settings of one engine, or null while the server does not have them. */
  private signIn(provider: SearchProvider) {
    const env = loadEnv();
    const [id, secret] =
      provider === 'google'
        ? [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET]
        : [env.BING_CLIENT_ID, env.BING_CLIENT_SECRET];
    // The engine sends the person back to the web app, where they are signed in.
    const redirect = `${env.WEB_ORIGIN.replace(/\/+$/, '')}/seo`;
    return id && secret ? { id, secret, redirect, ...SIGN_IN[provider] } : null;
  }

  private ready(provider: SearchProvider) {
    const settings = this.signIn(provider);
    if (!settings) {
      throw new BadRequestException('This sign-in is not set up on the server yet.');
    }
    return settings;
  }

  /** What is connected, without any secret. */
  async status(orgId: string) {
    const connected = await this.prisma.searchConnection.findMany({
      where: { organizationId: orgId },
      select: { provider: true, siteUrl: true },
    });
    return {
      connected,
      googleReady: !!this.signIn('google'),
      bingReady: !!this.signIn('bing'),
    };
  }

  /** Never follows redirects and never echoes the address: it carries the key. */
  private async json(url: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await this.http(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new UnprocessableEntityException('The search engine did not answer. Try again.');
    }
    const body = await res.json().catch(() => null);
    return res.ok ? (body ?? {}) : null;
  }

  private async save(
    orgId: string,
    userId: string,
    provider: SearchProvider,
    siteUrl: string,
    secret: Record<string, string>,
  ) {
    const data = { siteUrl, credentials: this.secrets.encrypt(secret), createdById: userId };
    await this.prisma.searchConnection.upsert({
      where: { organizationId_provider: { organizationId: orgId, provider } },
      create: { organizationId: orgId, provider, ...data },
      update: data,
    });
    return { provider, siteUrl };
  }

  private chooseSite(sites: string[], website?: string) {
    const site = pickSite(sites, website);
    if (site) return site;
    throw new UnprocessableEntityException(
      sites.length
        ? 'This website is not in this account. Type the right website, then connect again.'
        : 'This account has no verified website. Verify your website there first.',
    );
  }

  private async bingSites(url: string, init?: RequestInit) {
    const body = (await this.json(url, init)) as {
      d?: { Url: string; IsVerified: boolean }[];
    } | null;
    return body && (body.d ?? []).filter((s) => s.IsVerified).map((s) => s.Url);
  }

  async connectBing(orgId: string, userId: string, apiKey: string, website?: string) {
    const sites = await this.bingSites(`${BING}/GetUserSites?apikey=${encodeURIComponent(apiKey)}`);
    if (!sites) throw new UnprocessableEntityException('Bing refused this key. Copy it again.');
    return this.save(orgId, userId, 'bing', this.chooseSite(sites, website), { apiKey });
  }

  /** The Google or Bing page where the person allows us to read their searches. */
  signInStart(orgId: string, userId: string, provider: SearchProvider) {
    const settings = this.ready(provider);
    const state = this.secrets.encrypt({
      orgId,
      userId,
      provider,
      until: String(Date.now() + SIGN_IN_MS),
    });
    const query = new URLSearchParams({
      client_id: settings.id,
      redirect_uri: settings.redirect,
      response_type: 'code',
      scope: settings.scope,
      ...settings.extra,
      state,
    });
    return { url: `${settings.page}?${query}` };
  }

  private async token(provider: SearchProvider, fields: Record<string, string>) {
    const settings = this.ready(provider);
    const body = (await this.json(settings.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: settings.id,
        client_secret: settings.secret,
        ...fields,
      }),
    })) as { access_token?: string; refresh_token?: string } | null;
    if (!body?.access_token) {
      throw new UnprocessableEntityException('The sign-in was refused. Connect again.');
    }
    return { access: body.access_token, refresh: body.refresh_token };
  }

  /**
   * Finishes the sign-in. The state must have been made for this organization AND this person, so nobody can be
   * tricked into linking their own account to someone else's organization.
   */
  async signInFinish(
    orgId: string,
    userId: string,
    provider: SearchProvider,
    code: string,
    state: string,
    website?: string,
  ) {
    let made: Record<string, string> = {};
    try {
      made = this.secrets.decrypt(state);
    } catch {
      /* altered */
    }
    if (
      made.orgId !== orgId ||
      made.userId !== userId ||
      made.provider !== provider ||
      Number(made.until) < Date.now()
    ) {
      throw new BadRequestException('This sign-in has expired. Connect again.');
    }
    const { access, refresh } = await this.token(provider, {
      code,
      grant_type: 'authorization_code',
      redirect_uri: this.ready(provider).redirect,
    });
    if (!refresh) {
      throw new UnprocessableEntityException('The sign-in was refused. Connect again.');
    }
    const headers = { Authorization: `Bearer ${access}` };
    let sites: string[] | null;
    if (provider === 'bing') {
      sites = await this.bingSites(`${BING_SIGNED}/GetUserSites`, { headers });
    } else {
      const body = (await this.json(`${GOOGLE_API}/sites`, { headers })) as {
        siteEntry?: { siteUrl: string; permissionLevel: string }[];
      } | null;
      sites = (body?.siteEntry ?? [])
        .filter((s) => s.permissionLevel !== 'siteUnverifiedUser')
        .map((s) => s.siteUrl);
    }
    return this.save(orgId, userId, provider, this.chooseSite(sites ?? [], website), {
      refreshToken: refresh,
    });
  }

  private async find(orgId: string, provider: SearchProvider) {
    const row = await this.prisma.searchConnection.findUnique({
      where: { organizationId_provider: { organizationId: orgId, provider } },
    });
    if (!row) throw new NotFoundException('This account is not connected.');
    return row;
  }

  /** The saved connection and the headers to call its engine with. */
  private async access(orgId: string, provider: SearchProvider) {
    const row = await this.find(orgId, provider);
    const secret = this.secrets.decrypt(row.credentials);
    const refused = 'The connection stopped working. Disconnect and connect again.';
    let access = '';
    if (secret.refreshToken) {
      const fresh = await this.token(provider, {
        grant_type: 'refresh_token',
        refresh_token: secret.refreshToken,
      });
      access = fresh.access;
      // An engine may replace the long token; the old one then stops working.
      if (fresh.refresh && fresh.refresh !== secret.refreshToken) {
        await this.save(orgId, row.createdById, provider, row.siteUrl, {
          refreshToken: fresh.refresh,
        });
      }
    }
    return { row, secret, refused, headers: { Authorization: `Bearer ${access}` } };
  }

  async searches(orgId: string, provider: SearchProvider) {
    const { row, secret, refused, headers } = await this.access(orgId, provider);
    let rows: SearchRow[];
    if (provider === 'bing') {
      const site = `siteUrl=${encodeURIComponent(row.siteUrl)}`;
      const body = secret.apiKey
        ? await this.json(
            `${BING}/GetQueryStats?${site}&apikey=${encodeURIComponent(secret.apiKey)}`,
          )
        : await this.json(`${BING_SIGNED}/GetQueryStats?${site}`, { headers });
      if (!body) throw new UnprocessableEntityException(refused);
      rows = bingRows(body);
    } else {
      const day = (ago: number) =>
        new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
      const body = await this.json(
        `${GOOGLE_API}/sites/${encodeURIComponent(row.siteUrl)}/searchAnalytics/query`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: day(DAYS),
            endDate: day(1),
            dimensions: ['query'],
            rowLimit: 5000,
          }),
        },
      );
      if (!body) throw new UnprocessableEntityException(refused);
      rows = googleRows(body);
    }
    return { siteUrl: row.siteUrl, rows };
  }

  /** Where each page of the site stood on Google in the last 28 days, and in the 28 days before. */
  async pages(orgId: string) {
    const { row, refused, headers } = await this.access(orgId, 'google');
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const ask = async (from: number, to: number): Promise<PageRow[]> => {
      const body = await this.json(
        `${GOOGLE_API}/sites/${encodeURIComponent(row.siteUrl)}/searchAnalytics/query`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startDate: day(from),
            endDate: day(to),
            dimensions: ['page'],
            rowLimit: 1000,
          }),
        },
      );
      if (!body) throw new UnprocessableEntityException(refused);
      return googlePages(body);
    };
    // Google's newest days are still incomplete, so each stretch ends a couple of days ago.
    const now = await ask(WINDOW + 2, 2);
    const before = await ask(WINDOW * 2 + 2, WINDOW + 3);
    return { siteUrl: row.siteUrl, now, before };
  }

  async disconnect(orgId: string, provider: SearchProvider) {
    const row = await this.find(orgId, provider);
    await this.prisma.searchConnection.delete({ where: { id: row.id } });
    return { removed: true };
  }
}
