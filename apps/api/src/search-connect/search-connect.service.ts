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
import { bingRows, googleRows, pickSite, SearchRow } from './engines';

export const SEARCH_FETCH = Symbol('SEARCH_FETCH');
export type SearchProvider = 'google' | 'bing';

const BING = 'https://ssl.bing.com/webmaster/api.svc/json';
const GOOGLE_API = 'https://www.googleapis.com/webmasters/v3';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
/** How long a person has to finish signing in at Google. */
const SIGN_IN_MS = 15 * 60 * 1000;
const DAYS = 90;

@Injectable()
export class SearchConnectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretsService,
    @Inject(SEARCH_FETCH) private readonly http: typeof fetch,
  ) {}

  private google() {
    const env = loadEnv();
    return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          id: env.GOOGLE_CLIENT_ID,
          secret: env.GOOGLE_CLIENT_SECRET,
          // Google sends the person back to the web app, where they are signed in.
          redirect: `${env.WEB_ORIGIN.replace(/\/+$/, '')}/seo`,
        }
      : null;
  }

  /** What is connected, without any secret. */
  async status(orgId: string) {
    const connected = await this.prisma.searchConnection.findMany({
      where: { organizationId: orgId },
      select: { provider: true, siteUrl: true },
    });
    return { connected, googleReady: !!this.google() };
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

  async connectBing(orgId: string, userId: string, apiKey: string, website?: string) {
    const body = (await this.json(`${BING}/GetUserSites?apikey=${encodeURIComponent(apiKey)}`)) as {
      d?: { Url: string; IsVerified: boolean }[];
    } | null;
    if (!body) throw new UnprocessableEntityException('Bing refused this key. Copy it again.');
    const sites = (body.d ?? []).filter((s) => s.IsVerified).map((s) => s.Url);
    return this.save(orgId, userId, 'bing', this.chooseSite(sites, website), { apiKey });
  }

  /** The Google page where the person allows us to read their searches. */
  googleStart(orgId: string, userId: string) {
    const google = this.google();
    if (!google) throw new BadRequestException('Google is not set up on the server yet.');
    const state = this.secrets.encrypt({
      orgId,
      userId,
      until: String(Date.now() + SIGN_IN_MS),
    });
    const query = new URLSearchParams({
      client_id: google.id,
      redirect_uri: google.redirect,
      response_type: 'code',
      scope: SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${query}` };
  }

  private async token(fields: Record<string, string>) {
    const google = this.google();
    if (!google) throw new BadRequestException('Google is not set up on the server yet.');
    const body = (await this.json(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: google.id,
        client_secret: google.secret,
        ...fields,
      }),
    })) as { access_token?: string; refresh_token?: string } | null;
    if (!body?.access_token) {
      throw new UnprocessableEntityException('Google refused the sign-in. Connect again.');
    }
    return { access: body.access_token, refresh: body.refresh_token };
  }

  /**
   * Finishes the sign-in. The state must have been made for this organization AND this person, so nobody can be
   * tricked into linking their Google account to someone else's organization.
   */
  async googleFinish(orgId: string, userId: string, code: string, state: string, website?: string) {
    let made: Record<string, string> = {};
    try {
      made = this.secrets.decrypt(state);
    } catch {
      /* altered */
    }
    if (made.orgId !== orgId || made.userId !== userId || Number(made.until) < Date.now()) {
      throw new BadRequestException('This Google sign-in has expired. Connect again.');
    }
    const { access, refresh } = await this.token({
      code,
      grant_type: 'authorization_code',
      redirect_uri: this.google()!.redirect,
    });
    if (!refresh) {
      throw new UnprocessableEntityException('Google refused the sign-in. Connect again.');
    }
    const body = (await this.json(`${GOOGLE_API}/sites`, {
      headers: { Authorization: `Bearer ${access}` },
    })) as { siteEntry?: { siteUrl: string; permissionLevel: string }[] } | null;
    const sites = (body?.siteEntry ?? [])
      .filter((s) => s.permissionLevel !== 'siteUnverifiedUser')
      .map((s) => s.siteUrl);
    return this.save(orgId, userId, 'google', this.chooseSite(sites, website), {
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

  async searches(orgId: string, provider: SearchProvider) {
    const row = await this.find(orgId, provider);
    const secret = this.secrets.decrypt(row.credentials);
    const refused = 'The connection stopped working. Disconnect and connect again.';
    let rows: SearchRow[];
    if (provider === 'bing') {
      const body = await this.json(
        `${BING}/GetQueryStats?siteUrl=${encodeURIComponent(row.siteUrl)}&apikey=${encodeURIComponent(secret.apiKey!)}`,
      );
      if (!body) throw new UnprocessableEntityException(refused);
      rows = bingRows(body);
    } else {
      const { access } = await this.token({
        grant_type: 'refresh_token',
        refresh_token: secret.refreshToken!,
      });
      const day = (ago: number) =>
        new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
      const body = await this.json(
        `${GOOGLE_API}/sites/${encodeURIComponent(row.siteUrl)}/searchAnalytics/query`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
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

  async disconnect(orgId: string, provider: SearchProvider) {
    const row = await this.find(orgId, provider);
    await this.prisma.searchConnection.delete({ where: { id: row.id } });
    return { removed: true };
  }
}
