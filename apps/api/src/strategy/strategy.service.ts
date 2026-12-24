import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ContentKind } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  FetchFailedError,
  FetchedPage,
  UnsafeUrlError,
  safeFetchText,
} from '../sources/safe-fetch';
import { PAGE_FETCHER, PageFetcher, RobotsDisallowedError } from '../sources/sources.service';
import { Language } from '../studio/content-schemas';
import { detectLanguage } from '../sources/extract-text';
import {
  Brief,
  BriefCheck,
  CompetitorBrief,
  briefChecks,
  briefProblems,
  META_MAX,
  briefSchema,
  buildBriefPrompt,
  cleanBrief,
  competitorBrief,
} from './brief';
import { fitMeta } from '../studio/fit-meta';
import { buildStrategiesPrompt, cleanStrategies, strategiesSchema } from './strategies';
import { LANGUAGE_NAME } from '../studio/content-prompts';
import { buildPlanPrompt, cleanPlan, PlanInput, planLanguageOk, planSchema } from './plan';
import { buildIdeasPrompt, cleanIdeas, ideasSchema } from './more-ideas';
import sharp from 'sharp';
import { FREE_ROUTER } from '../ai/openrouter.provider';
import { safeFetchImage } from '../sources/safe-fetch';
import { altPrompt, altSchema, altTag, cleanAlt, picturesWithoutAlt } from './alt-text';
import { buildFaqPrompt, cleanFaq, faqBlock, faqSchema } from './faq';
import { findPage, sitemapUrls } from './find-page';
import { linkChance, pageKey } from './internal-links';
import { comparePages } from './compare';
import { blockedBots } from './robots';
import { checkPage } from './page-check';
import {
  buildSnippetPrompt,
  cleanSnippet,
  pageBrief,
  snippetSchema,
  snippetTags,
  headingTag,
} from './snippet';
import { auditPage, auditScore } from './site-audit';
import { CheckedPage, combine, pickPages } from './site-crawl';

/** Reads a site's sitemap, or null when there is none. */
export type SitemapFetcher = (originOrMap: string) => Promise<string | null>;
export const SITEMAP_FETCHER = Symbol('SITEMAP_FETCHER');
export const defaultSitemapFetcher: SitemapFetcher = async (from) => {
  try {
    const url = new URL(from).pathname === '/' ? `${from.replace(/\/$/, '')}/sitemap.xml` : from;
    const found = await safeFetchText(url, {
      allowedTypes: null,
      timeoutMs: 5000,
    });
    return found.body;
  } catch {
    return null;
  }
};

/** The home page plus this many others: enough to see patterns without loading the client's site much. */
const MORE_PAGES = 9;
/** Pages read when looking for places to link from. */
const LINK_PAGES = 25;
/** Sitemaps read from a sitemap index when looking for one page. */
const MORE_MAPS = 5;
/** A slow website must not keep the request open for minutes. */
const TIME_BUDGET_MS = 40_000;

export interface PlanRequest {
  business: string;
  location?: string;
  audience?: string;
  website?: string;
  sourceId?: string;
  competitors?: string[];
  searches?: string[];
  language: Language;
}

export interface BriefRequest {
  keyword: string;
  language: Language;
  business?: string;
  competitorUrl?: string;
  competitorTitle?: string;
  competitorSummary?: string;
}

/** Downloads one picture of a checked page, with the same protections as the page itself. */
export type PictureFetcher = (url: string) => Promise<{ bytes: Uint8Array }>;
export const PICTURE_FETCHER = Symbol('PICTURE_FETCHER');
export const defaultPictureFetcher: PictureFetcher = (url) =>
  safeFetchImage(url, { maxBytes: 5 * 1024 * 1024 });

const PICTURES_AT_ONCE = 4;

@Injectable()
export class StrategyService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAGE_FETCHER) private readonly pages: PageFetcher,
    private readonly ai: AiService,
    @Inject(SITEMAP_FETCHER) private readonly sitemaps: SitemapFetcher,
    @Inject(PICTURE_FETCHER) private readonly pictures: PictureFetcher = defaultPictureFetcher,
  ) {}

  /**
   * Looks at the first pictures of a page that have no description and writes one for each, on the free models
   * that can see. One AI generation per picture. A picture that cannot be read is listed without a description.
   */
  async describePictures(orgId: string, userId: string, url: string, fallback: Language) {
    const loaded = await this.load(url);
    const missing = picturesWithoutAlt(loaded.body, loaded.finalUrl);
    const page = pageBrief(loaded.body);
    const detected = detectLanguage(page.text);
    const language: Language = detected === 'unknown' ? fallback : detected;
    const pictures: { url: string; alt: string; tag: string | null }[] = [];
    let failure: unknown;
    for (const src of missing.slice(0, PICTURES_AT_ONCE)) {
      let alt = '';
      try {
        // Decoding it proves it is a picture, and a small copy is enough to describe it.
        const small = await sharp((await this.pictures(src)).bytes)
          .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();
        const out = await this.ai.generateJson(
          { orgId, userId },
          {
            model: FREE_ROUTER,
            ...altPrompt(language, page.title),
            temperature: 0.1,
            schema: altSchema,
            image: `data:image/jpeg;base64,${small.toString('base64')}`,
          },
        );
        alt = cleanAlt(out.data.alt);
      } catch (e) {
        failure = e;
      }
      pictures.push({ url: src, alt, tag: alt ? altTag(src, alt) : null });
    }
    if (failure && !pictures.some((p) => p.alt)) throw failure;
    return { total: missing.length, pictures };
  }

  /** Checks a public web page. Costs no AI generation. */
  async audit(url: string) {
    const page = await this.load(url);
    const result = auditPage(page.body, page.finalUrl);
    return { url: page.finalUrl, score: auditScore(result.checks), ...result };
  }

  /**
   * Checks the home page and a few other pages of the same site, one at a time. Pages that cannot be read are
   * listed instead of failing the whole check. Costs no AI generation.
   */
  async auditSite(url: string) {
    const started = Date.now();
    const home = await this.load(url);
    const sitemap = await this.sitemaps(new URL(home.finalUrl).origin);
    const checked: CheckedPage[] = [];
    const unreadable: string[] = [];
    const seen = new Set<string>();
    const add = (page: FetchedPage) => {
      if (seen.has(page.finalUrl)) return; // two addresses that lead to the same page count once
      seen.add(page.finalUrl);
      const result = auditPage(page.body, page.finalUrl);
      checked.push({
        url: page.finalUrl,
        title: result.title,
        score: auditScore(result.checks),
        checks: result.checks,
      });
    };
    add(home);
    for (const next of pickPages(home.finalUrl, home.body, sitemap, MORE_PAGES)) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      try {
        add(await this.load(next));
      } catch (e) {
        if (!(e instanceof BadRequestException || e instanceof UnprocessableEntityException))
          throw e;
        unreadable.push(next);
      }
    }
    return {
      url: home.finalUrl,
      hasSitemap: !!sitemap?.includes('<loc>'),
      blocked: blockedBots(
        (await this.sitemaps(`${new URL(home.finalUrl).origin}/robots.txt`)) ?? '',
      ),
      unreadable,
      ...combine(checked),
    };
  }

  /** The website's page a search is about: from its sitemap, else from its home page links. No AI. */
  async pageFor(website: string, query: string) {
    const home = await this.load(website);
    const found =
      findPage(query, await this.sitemapPages(new URL(home.finalUrl).origin)) ??
      findPage(query, pickPages(home.finalUrl, home.body, null, 200));
    return { url: found };
  }

  /** One lost answer must not read as "this site has no such page", so ask twice. */
  private async sitemap(url: string) {
    return (await this.sitemaps(url)) ?? (await this.sitemaps(url)) ?? '';
  }

  private async sitemapPages(origin: string) {
    const first = sitemapUrls(await this.sitemap(origin));
    const pages = [...first.pages];
    // Bigger sites list their sitemaps first (WordPress does): read the ones on the same site.
    for (const map of first.maps.filter((m) => m.startsWith(`${origin}/`)).slice(0, MORE_MAPS)) {
      pages.push(...sitemapUrls(await this.sitemap(map)).pages);
    }
    return pages.filter((u) => u.startsWith(`${origin}/`));
  }

  /** Other pages of the same site that speak of a search without linking to the page for it. No AI. */
  async internalLinks(target: string, query: string) {
    const started = Date.now();
    const home = await this.load(new URL(target).origin);
    const listed = await this.sitemapPages(new URL(home.finalUrl).origin);
    const addresses = new Map(
      [home.finalUrl, ...listed, ...pickPages(home.finalUrl, home.body, null, 100)]
        .filter((u) => pageKey(u) !== pageKey(target))
        .map((u) => [pageKey(u), u]),
    );
    const suggestions: { url: string; title: string; sentence: string }[] = [];
    let checked = 0;
    let linking = 0;
    for (const url of [...addresses.values()].slice(0, LINK_PAGES)) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      let page: FetchedPage;
      try {
        page = url === home.finalUrl ? home : await this.load(url);
      } catch (e) {
        if (e instanceof BadRequestException || e instanceof UnprocessableEntityException) continue;
        throw e;
      }
      checked++;
      const { linked, sentence } = linkChance(page.body, page.finalUrl, target, query);
      if (linked) linking++;
      else if (sentence) {
        suggestions.push({ url: page.finalUrl, title: pageBrief(page.body).title, sentence });
      }
    }
    return { checked, linking, suggestions: suggestions.slice(0, 5) };
  }

  /** What one page is missing for one search. No AI. */
  async checkPage(url: string, query: string) {
    const loaded = await this.load(url);
    return { url: loaded.finalUrl, ...checkPage(loaded.body, query) };
  }

  /** Your page beside a competitor's page for one search. No AI. */
  async compare(query: string, competitor: string, website?: string) {
    const [mine, theirs] = await Promise.all([
      website ? this.load(website) : null,
      this.load(competitor),
    ]);
    return comparePages(mine?.body ?? null, theirs.body, query);
  }

  /**
   * A better title and description for one page, written from what the page says, with the lines to paste.
   * Uses one AI generation. The page's own language wins over the screen language.
   */
  async suggestSnippet(
    orgId: string,
    userId: string,
    url: string,
    fallback: Language,
    keyword?: string,
  ) {
    const loaded = await this.load(url);
    const page = pageBrief(loaded.body);
    if (page.text.length < 40) {
      throw new UnprocessableEntityException('This page has too little text to work from.');
    }
    const detected = detectLanguage(page.text);
    const language: Language = detected === 'unknown' ? fallback : detected;
    const out = await this.ai.generateJson(
      { orgId, userId },
      {
        step: 'write',
        ...buildSnippetPrompt(page, language, keyword),
        temperature: 0.5,
        schema: snippetSchema,
      },
    );
    const { titles, descriptions, headings } = cleanSnippet(out.data, page);
    return {
      url: loaded.finalUrl,
      current: page.title,
      titles,
      descriptions,
      tags: titles[0] && descriptions[0] ? snippetTags(titles[0], descriptions[0]) : null,
      headings,
      headingTag: headings[0] ? headingTag(headings[0]) : null,
    };
  }

  /** Questions and answers taken from one page, with the block to paste. One AI generation. */
  async suggestFaq(
    orgId: string,
    userId: string,
    url: string,
    fallback: Language,
    keyword?: string,
  ) {
    const loaded = await this.load(url);
    const page = pageBrief(loaded.body);
    if (page.text.length < 200) {
      throw new UnprocessableEntityException('This page has too little text to work from.');
    }
    const detected = detectLanguage(page.text);
    const language: Language = detected === 'unknown' ? fallback : detected;
    const out = await this.ai.generateJson(
      { orgId, userId },
      {
        step: 'write',
        ...buildFaqPrompt(page, language, keyword),
        temperature: 0.3,
        schema: faqSchema,
      },
    );
    const faq = cleanFaq(out.data, page);
    return { faq, block: faq.length ? faqBlock(faq) : null };
  }

  private async load(url: string): Promise<FetchedPage> {
    let page: FetchedPage;
    try {
      page = await this.pages.fetch(url);
    } catch (e) {
      if (e instanceof UnsafeUrlError)
        throw new BadRequestException('This URL is not allowed. Use a public http(s) web page.');
      if (e instanceof RobotsDisallowedError) {
        throw new UnprocessableEntityException(
          'This website asks not to be checked automatically.',
        );
      }
      if (e instanceof FetchFailedError) throw new UnprocessableEntityException(e.message);
      throw e;
    }
    if (!/html/i.test(page.contentType)) {
      throw new UnprocessableEntityException('That address is not a web page.');
    }
    return page;
  }

  /** What each competitor page is about, read from the page itself. One that cannot be read is reported. */
  private async readCompetitors(urls: string[]) {
    return Promise.all(
      urls.map(async (url) => {
        try {
          const page = await this.audit(url);
          return {
            url: page.url,
            title: page.title,
            headings: page.headings.slice(0, 15),
            error: null,
          };
        } catch (e) {
          if (!(e instanceof BadRequestException || e instanceof UnprocessableEntityException))
            throw e;
          return { url, title: '', headings: [] as string[], error: e.message as string | null };
        }
      }),
    );
  }

  private async document(orgId: string, id: string) {
    const source = await this.prisma.source.findFirst({
      where: { id, organizationId: orgId },
      select: {
        title: true,
        summary: true,
        originalText: true,
        facts: { where: { verified: true }, select: { value: true }, take: 30 },
      },
    });
    if (!source) throw new NotFoundException('Document not found');
    return {
      title: source.title,
      summary: source.summary ?? '',
      facts: source.facts.map((f) => f.value),
      excerpt: source.originalText.slice(0, 3000),
    };
  }

  /** More blog ideas for a plan that exists: new topics only. Uses one AI generation. */
  async moreIdeas(
    orgId: string,
    userId: string,
    input: {
      business: string;
      location?: string;
      audience?: string;
      language: Language;
      knownTitles: string[];
      knownKeywords: string[];
      searches?: string[];
    },
  ) {
    const written = await this.prisma.contentPiece.findMany({
      where: { organizationId: orgId, kind: ContentKind.ARTICLE },
      select: { title: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const writtenTitles = written.map((w) => w.title);
    const { system, prompt, maxTokens } = buildIdeasPrompt({
      ...input,
      knownTitles: [...input.knownTitles, ...writtenTitles].slice(0, 60),
    });
    const out = await this.ai.generateJson(
      { orgId, userId },
      { step: 'write', system, prompt, maxTokens, temperature: 0.6, schema: ideasSchema },
    );
    const articles = cleanIdeas(
      out.data,
      { titles: input.knownTitles, keywords: input.knownKeywords },
      writtenTitles,
      input.language,
    );
    return { articles, model: out.model };
  }

  /** A keyword and blog plan. The website check is optional: if it fails, the plan is still made. */
  async plan(orgId: string, userId: string, input: PlanRequest) {
    let site: Awaited<ReturnType<StrategyService['audit']>> | null = null;
    let siteError: string | null = null;
    if (input.website) {
      try {
        site = await this.audit(input.website);
      } catch (e) {
        if (!(e instanceof BadRequestException || e instanceof UnprocessableEntityException))
          throw e;
        siteError = e.message;
      }
    }
    const competitors = await this.readCompetitors(input.competitors ?? []);
    const document = input.sourceId ? await this.document(orgId, input.sourceId) : undefined;
    const [org, written] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
      this.prisma.contentPiece.findMany({
        where: { organizationId: orgId, kind: ContentKind.ARTICLE },
        select: { title: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    const data: PlanInput = {
      business: input.business,
      location: input.location,
      audience: input.audience,
      language: input.language,
      document,
      competitors: competitors
        .filter((c) => !c.error)
        .map((c) => ({ title: c.title, headings: c.headings })),
      searches: input.searches,
      siteName: org?.name ?? '',
      website: site ? { title: site.title, headings: site.headings } : undefined,
    };
    const { system, prompt, maxTokens } = buildPlanPrompt(data);
    const ask = (extra = '') =>
      this.ai.generateJson(
        { orgId, userId },
        {
          step: 'write',
          system,
          prompt: prompt + extra,
          maxTokens,
          temperature: 0.4,
          schema: planSchema,
        },
      );
    let out = await ask();
    // Free models sometimes answer in English: asked once more, firmly; the second answer is kept either way.
    if (!planLanguageOk(cleanPlan(out.data, [], input.language), input.language)) {
      const name = LANGUAGE_NAME[input.language];
      out = await ask(
        `\n\nYour previous answer was not in ${name}. Write every sentence, title and name in ${name}.`,
      ).catch(() => out);
    }
    // A second answer, so a long reply that fails does not lose the plan.
    let strategies: ReturnType<typeof cleanStrategies> = { strategies: [], gaps: [] };
    let strategiesError: string | null = null;
    try {
      const more = await this.ai.generateJson(
        { orgId, userId },
        {
          step: 'write',
          ...buildStrategiesPrompt(data, input.language),
          temperature: 0.5,
          schema: strategiesSchema,
        },
      );
      strategies = cleanStrategies(more.data);
    } catch (e) {
      strategiesError = (e as Error).message;
    }
    return {
      ...strategies,
      strategiesError,
      competitors,
      ...cleanPlan(
        out.data,
        written.map((w) => w.title),
        input.language,
      ),
      site,
      siteError,
      model: out.model,
    };
  }

  /**
   * Prepares an article before it is written: a title, a description, related keywords and an outline, checked
   * against the SEO rules. Uses one AI generation, and a second one only to fix a rule the first broke.
   */
  async brief(orgId: string, userId: string, input: BriefRequest) {
    let competitor: (CompetitorBrief & { url: string }) | null = null;
    let competitorError: string | null = null;
    if (input.competitorUrl) {
      try {
        const page = await this.load(input.competitorUrl);
        competitor = { ...competitorBrief(page.body), url: page.finalUrl };
      } catch (e) {
        if (!(e instanceof BadRequestException || e instanceof UnprocessableEntityException))
          throw e;
        competitorError = e.message;
      }
    }
    // what the user typed about the competitor wins over what was read from its page
    const rival: CompetitorBrief | undefined =
      competitor || input.competitorTitle || input.competitorSummary
        ? {
            title: input.competitorTitle || competitor?.title || '',
            summary: input.competitorSummary || competitor?.summary || '',
            outline: competitor?.outline ?? [],
          }
        : undefined;

    let business = input.business?.trim() ?? '';
    if (!business) {
      const [org, kit] = await Promise.all([
        this.prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
        this.prisma.brandKit.findFirst({
          where: { organizationId: orgId, isActive: true },
          select: { description: true },
        }),
      ]);
      business = [org?.name, kit?.description].filter(Boolean).join(' - ');
    }

    const year = new Date().getFullYear();
    const ctx = {
      keyword: input.keyword,
      year,
      competitorTitle: rival?.title,
      allowed: [business, rival?.summary ?? '', rival?.title ?? ''],
    };
    let best: { brief: Brief; problems: string[]; model: string } | null = null;
    let problems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const { system, prompt, maxTokens } = buildBriefPrompt({
        keyword: input.keyword,
        language: input.language,
        year,
        business,
        competitor: rival,
        problems,
      });
      const out = await this.ai.generateJson(
        { orgId, userId },
        { step: 'write', system, prompt, maxTokens, temperature: 0.6, schema: briefSchema },
      );
      const brief = cleanBrief(out.data, ctx);
      problems = briefProblems(brief, ctx);
      if (!best || problems.length < best.problems.length)
        best = { brief, problems, model: out.model };
      if (problems.length === 0) break;
    }
    const final = best!;
    // Models often miss the length by a few words: cut at a word boundary rather than show a broken rule.
    if (final.brief.metaDescription.length > META_MAX) {
      final.brief.metaDescription = fitMeta(final.brief.metaDescription, META_MAX);
      final.problems = briefProblems(final.brief, ctx);
    }
    const checks: BriefCheck[] = briefChecks(final.brief, ctx);
    return {
      keyword: input.keyword,
      brief: final.brief,
      checks,
      problems: final.problems,
      competitor,
      competitorError,
      model: final.model,
    };
  }
}
