import { applyClearer, clearerPrompt, clearerSchema, sectionsToClear } from './clearer-rewrite';
import { applySection, sectionPrompt, sectionSchema } from './section-rewrite';
import { removeContactNoise } from './contact-noise';
import { removeRepeats } from './remove-repeats';
import { z } from 'zod';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApprovalStatus, ContentKind, ContentStatus, Prisma, SourceStatus } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { pastableHtml } from '../channels/article-html';
import { PrismaService } from '../prisma/prisma.service';
import { ApprovalsService } from './approvals.service';
import { fitMeta } from './fit-meta';
import { repeatSpots, repeatsPrompt, repeatsSchema, replaceRepeats } from './keyword-repeats';
import { insertExternalLinks, parseExternalLinks } from './article-sources';
import { checkLinks, linksIn } from './link-check';
import {
  addSiteLinks,
  insertInternalLinks,
  parseInternalLinks,
  sitePages,
  slugLinks,
  TextFetch,
} from './site-pages';
import { safeFetchText } from '../sources/safe-fetch';
import {
  addAnswerBoxes,
  answerBoxPrompt,
  answerBoxSchema,
  sectionsWithoutBox,
} from './answer-boxes';
import { addTable, hasTable, tablePrompt, tableSchema } from './article-table';
import { briefOf, buildSeoPrompt, SeoField, seoSuggestionSchema, usable } from './seo-assist';
import { protectPictures, restorePictures } from './translation-pictures';
import {
  ClaimWarning,
  findUnsupportedClaims,
  flattenStrings,
  seoChecks,
  seoScore,
} from './content-guard';
import { PromptContext, buildPrompt, buildTranslationPrompt } from './content-prompts';
import {
  articleTarget,
  MAX_SECTIONS,
  ArticleContent,
  articleWordCount,
  GenerationOptions,
  Kind,
  LANGUAGES,
  Language,
  generationEnvelope,
  normalizeLinkedin,
  sanitizeSlug,
  schemaFor,
  titleOf,
} from './content-schemas';
import { postedAt } from './posted';
import { manualPostContent, SocialKind } from './manual-post';

/** A first draft under this share of its word target is asked for again, once. */
const SHORT_ARTICLE_RATIO = 0.8;

const moreSectionsSchema = z.object({
  sections: z
    .array(z.object({ heading: z.string().trim().min(1), body: z.string().trim().min(1) }))
    .min(1)
    .max(6),
});

/** SEO checks need a focus keyword: the start of the main heading, when it is short enough to be one. */
function keywordFromHeading(h1: string): string | undefined {
  const start = h1.split(/[:|?]| [–—-] /)[0].trim();
  return start && start.length <= 80 && start.split(/\s+/).length <= 7 ? start : undefined;
}

const isLanguage = (v: unknown): v is Language => LANGUAGES.includes(v as Language);

/**
 * Links the saved text may keep: those checked when it was written, and (for older articles) any saved link that was
 * not flagged. A link the person adds is flagged on its first save, so it never becomes trusted this way.
 */
function trustedUrls(piece: {
  options?: unknown;
  content?: unknown;
  warnings?: unknown;
}): string[] {
  const flagged = new Set(
    ((piece.warnings ?? []) as ClaimWarning[]).map((w) => w.value.toLowerCase()),
  );
  const saved = flattenStrings(piece.content)
    .join('\n')
    .match(/https?:\/\/[^\s)>"'\]]+/gi);
  return [
    ...((piece.options as { verifiedUrls?: string[] } | null)?.verifiedUrls ?? []),
    ...(saved ?? []).filter((u) => !flagged.has(u.replace(/[.,;:!?]+$/, '').toLowerCase())),
  ];
}

/** The main body text of a piece, used to notice when a "translation" came back unchanged. */
function mainText(kind: Kind, c: any): string {
  const raw =
    kind === 'ARTICLE' ? c?.introduction : kind === 'INSTAGRAM' ? c?.caption : c?.postText;
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

@Injectable()
export class StudioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly approvals: ApprovalsService,
  ) {}

  /** Replaceable in tests so no real network is used. */
  linkDeps: import('./link-check').LinkCheckDeps = {};

  /** Reads a sitemap of the organization's website; null when it cannot be read. Replaced in tests. */
  sitemapFetch: TextFetch = async (url) => {
    try {
      return (await safeFetchText(url, { allowedTypes: null, timeoutMs: 5000 })).body;
    } catch {
      return null;
    }
  };

  // ---------- helpers ----------

  /**
   * Free models often stop an article early. When the first draft is clearly under its target, ask once
   * more, telling the model exactly how far it fell short, and keep whichever draft is longer.
   * The second attempt is best effort: if it fails (limits, timeouts), the first draft is still used.
   */
  private async lengthenIfShort<T extends { data: { content: unknown } }>(
    orgId: string,
    userId: string,
    request: Parameters<AiService['generateJson']>[1],
    first: T,
    options: GenerationOptions,
  ): Promise<T> {
    const target = articleTarget(options);
    const words = (r: T) => {
      try {
        return articleWordCount(r.data.content as ArticleContent);
      } catch {
        return 0;
      }
    };
    const firstWords = words(first);
    if (firstWords >= target * SHORT_ARTICLE_RATIO) return first;
    try {
      const second = (await this.ai.generateJson(
        { orgId, userId },
        {
          ...request,
          prompt: `${request.prompt}\n\nIMPORTANT: your previous draft had only ${firstWords} words, but the article body must be AT LEAST ${target} words. Write the complete article again, longer: develop every section with full paragraphs and add useful general explanation (no new facts, dates, numbers or links).`,
        },
      )) as unknown as T;
      return words(second) > firstWords ? second : first;
    } catch {
      return first;
    }
  }

  /**
   * Free models ignore "write more" when rewriting a whole article, so a natural one grows instead: a few more
   * sections are asked for and added, at most twice. What exists stays untouched; a failure keeps it as it is.
   */
  private async addSections<T extends { data: { content: unknown } }>(
    orgId: string,
    userId: string,
    request: Parameters<AiService['generateJson']>[1],
    first: T,
    options: GenerationOptions,
  ): Promise<T> {
    const article = first.data.content as ArticleContent;
    const target = articleTarget(options);
    // the last section usually leads to the conclusion (next step, demo), so it stays last
    const closing =
      article.sections.length > 1 ? article.sections[article.sections.length - 1] : null;
    for (let round = 0; round < 2; round++) {
      const have = articleWordCount(article);
      const room = MAX_SECTIONS - article.sections.length;
      if (have >= target * SHORT_ARTICLE_RATIO || room <= 0) break;
      try {
        const out = await this.ai.generateJson(
          { orgId, userId },
          {
            ...request,
            maxTokens: 3000,
            schema: moreSectionsSchema,
            prompt: `${request.prompt}\n\nThe article is already written but has only ${have} of ${target} words. Its headings are: ${article.sections.map((s) => s.heading).join(' | ')}.\nWrite as few as needed (2 to 4) MORE sections of 120 to 180 words each, in the same voice, each about a new angle for the reader that is about the business and its services: how to choose, what to ask, common doubts about the subject of the facts. Never a general story or daily scene that has nothing to do with the business. Do not repeat anything those headings cover. Each confirmed fact may be mentioned only once in the whole article and the sections already written have used them, so write about the reader's situation instead. Add no new facts, dates, numbers or links.\nIgnore the JSON format above and return ONLY {"sections":[{"heading": string, "body": string}]}.`,
          },
        );
        const at = closing ? article.sections.indexOf(closing) : article.sections.length;
        article.sections.splice(at, 0, ...out.data.sections.slice(0, room));
      } catch {
        break;
      }
    }
    return first;
  }

  /**
   * The focus keyword used too often (free models put it in every heading and answer box) is said in other words
   * where it is one use too many. One more AI generation, only when needed; on failure the article stays as written.
   * Runs before the claim check, so the rewritten sentences are checked like the rest.
   */
  private async fewerRepeats(
    orgId: string,
    userId: string,
    content: any,
    keyword: string,
    language: Language,
  ) {
    const spots = repeatSpots(content, keyword);
    if (spots.length < 2) return content;
    try {
      const { system, prompt, maxTokens } = repeatsPrompt(spots, keyword, language);
      const out = await this.ai.generateJson(
        { orgId, userId },
        { step: 'write', system, prompt, maxTokens, temperature: 0.4, schema: repeatsSchema },
      );
      return replaceRepeats(content, keyword, out.data.rewrites).article;
    } catch {
      return content;
    }
  }

  /** Asks once for a clearer version of the choppy sections. Best effort: the first draft stays if it fails. */
  private async clearerSections(
    orgId: string,
    userId: string,
    article: ArticleContent,
    language: Language,
  ) {
    const wanted = sectionsToClear(article);
    if (!wanted.length) return { article, changed: 0 };
    const { system, prompt, maxTokens } = clearerPrompt(article, wanted, language);
    const out = await this.ai.generateJson(
      { orgId, userId },
      { step: 'write', system, prompt, maxTokens, temperature: 0.5, schema: clearerSchema },
    );
    return applyClearer(article, wanted, out.data.sections as { section: number; body: string }[]);
  }

  private async loadSource(orgId: string, sourceId: string) {
    // Scoped by organization: another tenant's source is simply "not found".
    const source = await this.prisma.source.findFirst({
      where: { id: sourceId, organizationId: orgId },
    });
    if (!source) throw new NotFoundException('Document not found');
    if (source.status !== SourceStatus.EXTRACTED) {
      throw new UnprocessableEntityException({
        code: 'SOURCE_NOT_READY',
        message: 'Read and check this document before creating content.',
      });
    }
    return source;
  }

  private async context(orgId: string, sourceId: string) {
    const [org, brand, facts] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: orgId } }),
      this.prisma.brandKit.findFirst({ where: { organizationId: orgId, isActive: true } }),
      this.prisma.sourceFact.findMany({ where: { sourceId }, orderBy: { createdAt: 'asc' } }),
    ]);
    return {
      org,
      brand,
      verified: facts.filter((f) => f.verified),
      unverifiedCount: facts.filter((f) => !f.verified).length,
    };
  }

  /** Text the content is allowed to contain concrete details from. */
  private corpus(
    verified: { value: string; quote: string | null }[],
    org: { name: string } | null,
    brand: { websiteUrl: string | null; description: string | null; socialUrls: unknown } | null,
    options: Partial<GenerationOptions>,
    extra: string[] = [],
  ): string[] {
    return [
      ...verified.flatMap((f) => [f.value, f.quote ?? '']),
      org?.name ?? '',
      brand?.websiteUrl ?? '',
      brand?.description ?? '',
      ...Object.values((brand?.socialUrls as Record<string, string>) ?? {}),
      options.instructions ?? '',
      options.audience ?? '',
      options.primaryKeyword ?? '',
      options.seoTitle ?? '',
      options.metaDescription ?? '',
      ...(options.relatedKeywords ?? []),
      ...(options.outline ?? []).map((h) => h.heading),
      ...extra,
    ];
  }

  private postProcess(kind: Kind, content: any, keyword?: string) {
    if (kind === 'ARTICLE') {
      content.slug = sanitizeSlug(content.slug, content.seoTitle ?? content.h1, keyword);
      if (typeof content.metaDescription === 'string')
        content.metaDescription = fitMeta(content.metaDescription);
    }
    if (kind === 'LINKEDIN') return normalizeLinkedin(content);
    return content;
  }

  /**
   * The authority websites the writer proposed are checked over the web; only those that really answer are put in
   * the article (at most one per section). The proposal itself is dropped, and the addresses that were kept are
   * returned so the claim check does not flag them.
   */
  private async addSources(content: any, language: Language) {
    const candidates = parseExternalLinks(content.externalLinks);
    delete content.externalLinks;
    if (!candidates.length) return { content, urls: [] as string[] };
    let results: Awaited<ReturnType<typeof checkLinks>>;
    try {
      results = await checkLinks(
        candidates.map((c) => c.url),
        this.linkDeps,
      );
    } catch {
      return { content, urls: [] as string[] };
    }
    const good = candidates.flatMap((c, i) => {
      const r = results[i];
      if (r?.status === 'ok') return [c];
      if (r?.status === 'redirect' && r.finalUrl) return [{ ...c, url: r.finalUrl }];
      return [];
    });
    return {
      content: insertExternalLinks(content, good, language),
      urls: good.map((g) => g.url),
    };
  }

  /** Warnings for claims not found in the allowed text; an unverified Facebook link is removed outright. */
  private assess(kind: Kind, content: any, allowed: string[]) {
    const warnings: ClaimWarning[] = findUnsupportedClaims(content, allowed);
    if (
      kind === 'FACEBOOK' &&
      content.link &&
      findUnsupportedClaims({ link: content.link }, allowed).length
    ) {
      content.link = null;
      warnings.push({
        type: 'url',
        value: 'link',
        message: 'An unverified link was removed from the post.',
      });
    }
    return warnings;
  }

  private async websiteOf(orgId: string) {
    const brand = await this.prisma.brandKit.findFirst({
      where: { organizationId: orgId, isActive: true },
    });
    return brand?.websiteUrl;
  }

  private async present(piece: any) {
    const opts = (piece.options ?? {}) as Partial<GenerationOptions>;
    if (piece.kind !== ContentKind.ARTICLE) return { piece };
    const checks = seoChecks(piece.content as ArticleContent, {
      primaryKeyword: opts.primaryKeyword,
      length: opts.length ?? 'medium',
      voice: opts.voice,
      websiteUrl: await this.websiteOf(piece.organizationId),
    });
    return { piece, seoChecks: checks, seoScore: seoScore(checks) };
  }

  // ---------- generation ----------

  async generate(
    orgId: string,
    userId: string,
    dto: { sourceId: string; kind: Kind; options: GenerationOptions },
  ) {
    const source = await this.loadSource(orgId, dto.sourceId);
    const { org, brand, verified, unverifiedCount } = await this.context(orgId, source.id);
    if (!verified.length) {
      throw new UnprocessableEntityException({
        code: 'NO_VERIFIED_FACTS',
        message: 'This document has no confirmed details yet. Check and confirm its details first.',
      });
    }

    const brandLang = brand?.defaultLanguage;
    const language: Language =
      dto.options.language ??
      (isLanguage(brandLang) ? brandLang : isLanguage(source.language) ? source.language : 'en');
    const options: GenerationOptions = { ...dto.options, language };

    const refs = verified.map((f, i) => ({
      ref: `F${i + 1}`,
      id: f.id,
      kind: f.kind,
      value: f.value,
    }));
    const pages =
      dto.kind === 'ARTICLE' ? await sitePages(brand?.websiteUrl, this.sitemapFetch) : [];
    const ctx: PromptContext = {
      sitePages: pages,
      orgName: org?.name ?? 'The organization',
      brand,
      source: {
        title: source.title,
        classification: source.classification,
        summary: source.summary,
      },
      facts: refs.map(({ ref, kind, value }) => ({ ref, kind, value })),
      options,
      language,
    };
    const { system, prompt, maxTokens } = buildPrompt(dto.kind, ctx);

    // AI errors (quota, rate limit, not configured...) propagate with their own clear codes.
    const request = {
      step: 'write' as const,
      system,
      prompt,
      maxTokens,
      temperature: options.voice === 'natural' ? 0.7 : 0.6,
      schema: generationEnvelope(dto.kind),
    };
    let out = await this.ai.generateJson({ orgId, userId }, request);
    if (dto.kind === 'ARTICLE')
      out =
        options.voice === 'natural'
          ? await this.addSections(orgId, userId, request, out, options)
          : await this.lengthenIfShort(orgId, userId, request, out, options);

    let content = this.postProcess(dto.kind, out.data.content as any, options.primaryKeyword);
    let internalUrls: string[] = [];
    if (dto.kind === 'ARTICLE') {
      // Own pages first: the authority links added next never replace an existing link.
      const raw = content as any;
      const links = parseInternalLinks(raw.internalLinks, pages);
      delete raw.internalLinks;
      // Then any page whose subject the text already names, so links do not depend on the model alone.
      for (const found of slugLinks(
        pages,
        (raw.sections ?? []).map((x: any) => x.body),
      )) {
        if (!links.some((l) => l.url === found.url)) links.push(found);
      }
      content = insertInternalLinks(raw, links);
      internalUrls = links.map((l) => l.url);
    }
    let sourceUrls: string[] = [];
    if (dto.kind === 'ARTICLE')
      ({ content, urls: sourceUrls } = await this.addSources(content, language));
    if (dto.kind === 'ARTICLE' && options.primaryKeyword)
      content = await this.fewerRepeats(orgId, userId, content, options.primaryKeyword, language);
    // A fact said again in another section reads badly; the first mention stays.
    if (dto.kind === 'ARTICLE') content = removeRepeats(content as ArticleContent).article;
    // Contact details and coordinates belong in the closing call to action and the FAQ, not in the running text.
    if (dto.kind === 'ARTICLE') content = removeContactNoise(content as ArticleContent).article;
    // The natural voice is meant to read clearly: a draft that still comes back as tiny sentences is rewritten once.
    if (dto.kind === 'ARTICLE' && options.voice === 'natural') {
      try {
        content = (await this.clearerSections(orgId, userId, content as ArticleContent, language))
          .article;
      } catch {
        // keep the first draft
      }
    }
    const allowed = this.corpus(verified, org, brand, options, [...sourceUrls, ...internalUrls]);
    const warnings = this.assess(dto.kind, content, allowed);
    const usedFactIds = [
      ...new Set(
        out.data.usedFacts
          .map((r) => refs.find((x) => x.ref === r.toUpperCase().trim())?.id)
          .filter(Boolean),
      ),
    ] as string[];

    const piece = await this.prisma.contentPiece.create({
      data: {
        organizationId: orgId,
        sourceId: source.id,
        kind: dto.kind,
        status: warnings.length ? ContentStatus.NEEDS_REVIEW : ContentStatus.DRAFT,
        language,
        title: titleOf(dto.kind, content),
        content: content as Prisma.InputJsonValue,
        // The addresses the system itself checked or found, so later edits do not flag them.
        options: {
          ...options,
          ...(options.voice === 'natural' && !options.primaryKeyword
            ? { primaryKeyword: keywordFromHeading((content as ArticleContent).h1) }
            : {}),
          verifiedUrls: [...sourceUrls, ...internalUrls],
        } as unknown as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        usedFactIds,
        model: out.model,
        provider: out.provider,
        createdById: userId,
      },
    });
    return {
      ...(await this.present(piece)),
      factsAvailable: verified.length,
      excludedUnverified: unverifiedCount,
    };
  }

  async translate(orgId: string, userId: string, id: string, target: Language) {
    const original = await this.find(orgId, id);
    if (original.language === target)
      throw new BadRequestException('The content is already in this language.');
    const kind = original.kind as Kind;
    const { org, brand, verified } = await this.context(orgId, original.sourceId);

    // Pictures inside an article are taken out for the translator and put back afterwards, so the translation
    // keeps them (with their description translated) instead of the model mangling the syntax.
    const protectedArticle = kind === 'ARTICLE' ? protectPictures(original.content) : null;
    const { system, prompt, maxTokens } = buildTranslationPrompt(
      kind,
      protectedArticle ? protectedArticle.content : original.content,
      target,
      original.language,
    );
    const out = await this.ai.generateJson(
      { orgId, userId },
      {
        step: 'translate',
        system,
        prompt,
        maxTokens,
        temperature: 0.2,
        schema: generationEnvelope(kind),
      },
    );

    const content = this.postProcess(
      kind,
      protectedArticle
        ? restorePictures(out.data.content, protectedArticle.pictures)
        : (out.data.content as any),
    );
    // Lazy models sometimes hand the text back untranslated: refuse that instead of saving a fake translation.
    const before = mainText(kind, original.content);
    if (before.length > 0 && before === mainText(kind, content)) {
      throw new HttpException(
        {
          code: 'TRANSLATION_UNCHANGED',
          message: 'The AI returned the text without translating it. Please try again.',
          retryable: true,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
    // Fields that must not change in translation.
    if (kind === 'ARTICLE') content.slug = (original.content as any).slug;
    if (kind === 'LINKEDIN') content.imageMode = (original.content as any).imageMode;
    const options = {
      ...((original.options as object) ?? {}),
      language: target,
    } as Partial<GenerationOptions>;
    // Numbers/links in the translation may match either the verified facts or the original text.
    const allowed = this.corpus(verified, org, brand, options, flattenStrings(original.content));
    const warnings = this.assess(kind, content, allowed);

    const piece = await this.prisma.contentPiece.create({
      data: {
        organizationId: orgId,
        sourceId: original.sourceId,
        kind: original.kind,
        status: warnings.length ? ContentStatus.NEEDS_REVIEW : ContentStatus.DRAFT,
        language: target,
        title: titleOf(kind, content),
        content: content as Prisma.InputJsonValue,
        options: options as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        usedFactIds: original.usedFactIds as Prisma.InputJsonValue,
        translatedFromId: original.id,
        model: out.model,
        provider: out.provider,
        createdById: userId,
      },
    });
    return this.present(piece);
  }

  // ---------- reading & editing ----------

  private async find(orgId: string, id: string) {
    const piece = await this.prisma.contentPiece.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!piece) throw new NotFoundException('Content not found');
    return piece;
  }

  async list(
    orgId: string,
    filter: {
      sourceId?: string;
      kind?: Kind;
      approvalStatus?: ApprovalStatus;
      campaignId?: string;
      scheduledFrom?: Date;
      scheduledTo?: Date;
    },
  ) {
    const pieces = await this.prisma.contentPiece.findMany({
      where: {
        organizationId: orgId,
        ...(filter.sourceId ? { sourceId: filter.sourceId } : {}),
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.approvalStatus ? { approvalStatus: filter.approvalStatus } : {}),
        ...(filter.campaignId ? { campaignId: filter.campaignId } : {}),
        ...(filter.scheduledFrom || filter.scheduledTo
          ? {
              scheduledFor: {
                ...(filter.scheduledFrom ? { gte: filter.scheduledFrom } : {}),
                ...(filter.scheduledTo ? { lt: filter.scheduledTo } : {}),
              },
            }
          : {}),
      },
      select: {
        id: true,
        sourceId: true,
        kind: true,
        status: true,
        approvalStatus: true,
        scheduledFor: true,
        campaignId: true,
        language: true,
        title: true,
        edited: true,
        translatedFromId: true,
        warnings: true,
        options: true,
        createdAt: true,
        updatedAt: true,
      },
      // A calendar query reads in date order; the normal list shows newest first.
      orderBy:
        filter.scheduledFrom || filter.scheduledTo
          ? { scheduledFor: 'asc' }
          : { createdAt: 'desc' },
      take: 200,
    });
    // Only the focus keyword is needed from the options (the SEO plan uses it to mark what is written).
    return pieces.map(({ options, ...piece }) => ({
      ...piece,
      primaryKeyword: (options as Partial<GenerationOptions> | null)?.primaryKeyword ?? null,
      postedAt: postedAt(options),
    }));
  }

  async detail(orgId: string, id: string) {
    const piece = await this.find(orgId, id);
    const source = await this.prisma.source.findFirst({
      where: { id: piece.sourceId, organizationId: orgId },
      select: { id: true, title: true },
    });
    return { ...(await this.present(piece)), source };
  }

  /** Replaces the content with a human-edited version, re-validating it and re-checking its claims. */
  /** Validates edited content and finds claims that are not in the verified facts. Saves nothing. */
  private async evaluate(orgId: string, piece: any, rawContent: unknown) {
    const kind = piece.kind as Kind;
    const parsed = schemaFor(kind).safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const content = this.postProcess(kind, parsed.data as any);
    const { org, brand, verified } = await this.context(orgId, piece.sourceId);
    const options = (piece.options ?? {}) as Partial<GenerationOptions>;
    const extra = piece.translatedFromId
      ? await this.originalText(orgId, piece.translatedFromId)
      : [];
    extra.push(...trustedUrls(piece));
    const warnings = this.assess(kind, content, this.corpus(verified, org, brand, options, extra));
    return { kind, content, warnings };
  }

  /** A person vouches for a flagged link: it is remembered and no longer flagged. The text is not changed. */
  async confirmLink(orgId: string, id: string, url: string) {
    const piece = await this.find(orgId, id);
    if (!/^(https?:\/\/|www\.)[^\s)>"'\]]+$/i.test(url) || url.length > 500)
      throw new BadRequestException('That is not a web link.');
    const options = (piece.options ?? {}) as { verifiedUrls?: string[] };
    const warnings = ((piece.warnings ?? []) as unknown as ClaimWarning[]).filter(
      (w) => w.value.toLowerCase() !== url.toLowerCase(),
    );
    const updated = await this.prisma.contentPiece.update({
      where: { id: piece.id },
      data: {
        options: {
          ...options,
          verifiedUrls: [...new Set([...(options.verifiedUrls ?? []), url])].slice(-100),
        } as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        ...(piece.status === ContentStatus.NEEDS_REVIEW && !warnings.length
          ? { status: ContentStatus.DRAFT }
          : {}),
      },
    });
    return this.present(updated);
  }

  /** Adds links to the organization's own pages in a text being edited. Saves nothing and asks no AI. */
  async siteLinks(orgId: string, id: string, rawContent: unknown) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE)
      throw new BadRequestException('Links can only be added to articles.');
    const parsed = schemaFor('ARTICLE').safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const website = await this.websiteOf(orgId);
    if (!website)
      throw new UnprocessableEntityException('Add your website address in the brand kit first.');
    const pages = await sitePages(website, this.sitemapFetch);
    if (!pages.length)
      throw new UnprocessableEntityException('The sitemap of your website could not be read.');
    const { article, added } = addSiteLinks(parsed.data as ArticleContent, pages);
    return { content: article, added };
  }

  /** Live check while editing: the same verdict saving would give, without saving and without any AI call. */
  async check(orgId: string, id: string, rawContent: unknown, keyword?: string | null) {
    const piece = await this.find(orgId, id);
    const { kind, content, warnings } = await this.evaluate(orgId, piece, rawContent);
    const seo =
      kind === ContentKind.ARTICLE
        ? await this.seoFor(orgId, content as ArticleContent, piece.options, keyword)
        : {};
    return {
      warnings,
      status: warnings.length ? ContentStatus.NEEDS_REVIEW : ContentStatus.DRAFT,
      ...seo,
    };
  }

  /** The SEO checks for a text, with the focus keyword given now or, failing that, the one saved earlier. */
  private async seoFor(
    orgId: string,
    content: ArticleContent,
    options: unknown,
    keyword?: string | null,
  ) {
    const opts = (options ?? {}) as Partial<GenerationOptions>;
    const checks = seoChecks(content, {
      primaryKeyword: keyword === undefined ? opts.primaryKeyword : (keyword ?? undefined),
      length: opts.length ?? 'medium',
      voice: opts.voice,
      websiteUrl: await this.websiteOf(orgId),
    });
    return { seoChecks: checks, seoScore: seoScore(checks) };
  }

  async update(
    orgId: string,
    id: string,
    rawContent: unknown,
    actorId: string,
    keyword?: string | null,
  ) {
    const piece = await this.find(orgId, id);
    const { kind, content, warnings } = await this.evaluate(orgId, piece, rawContent);

    const options = {
      ...((piece.options ?? {}) as Record<string, unknown>),
      // Clearing the box removes the keyword; leaving it out of the request keeps the saved one.
      ...(keyword === undefined ? {} : { primaryKeyword: keyword?.trim() || undefined }),
    };
    const updated = await this.prisma.contentPiece.update({
      where: { id: piece.id },
      data: {
        content: content as Prisma.InputJsonValue,
        title: titleOf(kind, content),
        warnings: warnings as unknown as Prisma.InputJsonValue,
        status: warnings.length ? ContentStatus.NEEDS_REVIEW : ContentStatus.DRAFT,
        edited: true,
        ...(keyword === undefined ? {} : { options: options as Prisma.InputJsonValue }),
      },
    });
    // An edit voids any pending review or approval: the reviewed text is no longer the saved text.
    const final = (await this.approvals.invalidateAfterEdit(orgId, piece, actorId)) ?? updated;
    return this.present(final);
  }

  /**
   * Ideas for an article's SEO title, meta description or focus keyword, written by the AI from the article itself.
   * Anything that mentions a date, number, link or email the article and its verified facts do not support is
   * dropped, and so is anything too short or too long to pass the SEO checks. Nothing is saved: the person chooses.
   */
  /** Writes the missing answer boxes of a text being edited. Saves nothing: the person checks and saves. */
  async answerBoxes(orgId: string, userId: string, id: string, rawContent: unknown) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE)
      throw new BadRequestException('Answer boxes are for articles.');
    const parsed = schemaFor('ARTICLE').safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const article = parsed.data as ArticleContent;
    const wanted = sectionsWithoutBox(article);
    if (!wanted.length) return { content: article, added: 0 };
    const { system, prompt, maxTokens } = answerBoxPrompt(article, wanted, piece.language);
    const out = await this.ai.generateJson(
      { orgId, userId },
      { step: 'write', system, prompt, maxTokens, temperature: 0.7, schema: answerBoxSchema },
    );
    const { org, brand, verified } = await this.context(orgId, piece.sourceId);
    const known = this.corpus(verified, org, brand, {});
    const result = addAnswerBoxes(
      article,
      wanted,
      out.data.answers as { section: number; answer: string }[],
      (text, i) =>
        findUnsupportedClaims({ text }, [...known, article.sections[i].body]).length === 0,
    );
    return { content: result.article, added: result.added };
  }

  /** Rewrites choppy sections of the text being edited so they read clearly. Saves nothing: the person checks and saves. */
  async clearer(orgId: string, userId: string, id: string, rawContent: unknown) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE)
      throw new BadRequestException('Clearer text is for articles.');
    const parsed = schemaFor('ARTICLE').safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const article = parsed.data as ArticleContent;
    const result = await this.clearerSections(orgId, userId, article, piece.language as Language);
    return { content: result.article, added: result.changed };
  }

  /** Rewrites one section of the text being edited as asked. Saves nothing: the person checks and saves. */
  async rewriteSection(
    orgId: string,
    userId: string,
    id: string,
    rawContent: unknown,
    index: number,
    instruction?: string,
  ) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE)
      throw new BadRequestException('Section rewriting is for articles.');
    const parsed = schemaFor('ARTICLE').safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const article = parsed.data as ArticleContent;
    if (!article.sections[index]) throw new BadRequestException('That section does not exist.');
    const { org, brand, verified } = await this.context(orgId, piece.sourceId);
    const { system, prompt, maxTokens } = sectionPrompt(
      article,
      index,
      instruction,
      piece.language,
      verified.map((f) => f.value),
    );
    const out = await this.ai.generateJson(
      { orgId, userId },
      { step: 'write', system, prompt, maxTokens, temperature: 0.6, schema: sectionSchema },
    );
    const known = [...this.corpus(verified, org, brand, {}), article.sections[index].body];
    const result = applySection(
      article,
      index,
      out.data.body,
      (text) => findUnsupportedClaims({ text }, known).length === 0,
    );
    return { content: result.article, added: result.changed ? 1 : 0 };
  }

  /** One table summing up the text being edited, if it has none. Saves nothing. */
  async summaryTable(orgId: string, userId: string, id: string, rawContent: unknown) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE)
      throw new BadRequestException('Tables are for articles.');
    const parsed = schemaFor('ARTICLE').safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const article = parsed.data as ArticleContent;
    if (hasTable(article)) return { content: article, added: 0 };
    const { system, prompt, maxTokens } = tablePrompt(article, piece.language);
    const out = await this.ai.generateJson(
      { orgId, userId },
      { step: 'write', system, prompt, maxTokens, temperature: 0.3, schema: tableSchema },
    );
    const { org, brand, verified } = await this.context(orgId, piece.sourceId);
    const known = [
      ...this.corpus(verified, org, brand, {}),
      ...article.sections.map((s) => s.body),
    ];
    const result = addTable(
      article,
      out.data as Parameters<typeof addTable>[1],
      (text) => findUnsupportedClaims({ text }, known).length === 0,
    );
    return { content: result.article, added: result.added };
  }

  async seoSuggest(
    orgId: string,
    userId: string,
    id: string,
    input: { field: SeoField; keyword?: string | null; content?: unknown },
  ) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE) {
      throw new BadRequestException('SEO suggestions are for articles');
    }
    const draft =
      input.content && typeof input.content === 'object' ? input.content : piece.content;
    const language = (isLanguage(piece.language) ? piece.language : 'en') as Language;
    const keyword = (
      input.keyword ??
      ((piece.options as any)?.primaryKeyword as string | undefined) ??
      ''
    )
      .toString()
      .trim()
      .slice(0, 80);
    const { org, brand, verified } = await this.context(orgId, piece.sourceId);
    const { system, prompt, maxTokens } = buildSeoPrompt(
      input.field,
      briefOf(draft),
      language,
      keyword || undefined,
      org?.name ?? '',
    );
    const out = await this.ai.generateJson(
      { orgId, userId },
      {
        step: 'translate',
        system,
        prompt,
        maxTokens,
        temperature: 0.6,
        schema: seoSuggestionSchema,
      },
    );
    const allowed = this.corpus(
      verified,
      org,
      brand,
      { primaryKeyword: keyword || undefined },
      flattenStrings(draft),
    );
    const supported = out.data.suggestions.filter(
      (text) => findUnsupportedClaims({ text }, allowed).length === 0,
    );
    return { field: input.field, suggestions: usable(input.field, supported) };
  }

  /**
   * Checks the links of an article (the draft being edited, or the saved text) and says which work, which move,
   * which are broken and which could not be checked. Only public web addresses are ever contacted.
   */
  /** The article body as HTML to paste into a website, from the draft being edited. Saves nothing. */
  async websiteHtml(orgId: string, id: string, rawContent: unknown) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE) {
      throw new BadRequestException('Website text is for articles');
    }
    const parsed = schemaFor(piece.kind as Kind).safeParse(rawContent);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return pastableHtml(parsed.data, piece.language);
  }

  async checkArticleLinks(orgId: string, id: string, draft?: unknown) {
    const piece = await this.find(orgId, id);
    if (piece.kind !== ContentKind.ARTICLE) {
      throw new BadRequestException('Link checks are for articles');
    }
    const content: any = draft && typeof draft === 'object' ? draft : piece.content;
    const texts = [
      content?.introduction,
      content?.conclusion,
      ...(Array.isArray(content?.sections) ? content.sections : []).flatMap((x: any) => [
        x?.body,
        ...(Array.isArray(x?.subsections) ? x.subsections : []).map((y: any) => y?.body),
      ]),
      ...(Array.isArray(content?.faq) ? content.faq : []).map((f: any) => f?.answer),
    ].filter((t): t is string => typeof t === 'string');
    const urls = linksIn(texts);
    return { checked: urls.length, results: await checkLinks(urls, this.linkDeps) };
  }

  private async originalText(orgId: string, id: string): Promise<string[]> {
    const o = await this.prisma.contentPiece.findFirst({ where: { id, organizationId: orgId } });
    return o ? flattenStrings(o.content) : [];
  }

  /** A social post the person wrote next to a design. Its text is checked like any other edit. */
  async createManualPost(
    orgId: string,
    userId: string,
    input: { sourceId: string; kind: SocialKind; language: string; text: string; alt?: string },
  ) {
    const source = await this.prisma.source.findFirst({
      where: { id: input.sourceId, organizationId: orgId },
      select: { id: true },
    });
    if (!source) throw new NotFoundException('Document not found');
    const { kind, content, warnings } = await this.evaluate(
      orgId,
      { kind: input.kind, sourceId: source.id, options: {} },
      manualPostContent(input.kind, input.text, input.alt),
    );
    const piece = await this.prisma.contentPiece.create({
      data: {
        organizationId: orgId,
        sourceId: source.id,
        kind: input.kind as ContentKind,
        status: warnings.length ? ContentStatus.NEEDS_REVIEW : ContentStatus.DRAFT,
        language: input.language,
        title: titleOf(kind, content),
        content: content as Prisma.InputJsonValue,
        options: {} as Prisma.InputJsonValue,
        warnings: warnings as unknown as Prisma.InputJsonValue,
        usedFactIds: [] as Prisma.InputJsonValue,
        edited: true,
        createdById: userId,
      },
    });
    return this.present(piece);
  }

  /** A copy to rework or reuse: same text and options, back to a plain draft (no schedule, approval or public link). */
  async duplicate(orgId: string, userId: string, id: string) {
    const piece = await this.find(orgId, id);
    // The copy has not been published anywhere yet, so it must not keep the "posted" mark.
    const { postedAt: _posted, ...options } = (piece.options ?? {}) as Record<string, unknown>;
    const copy = await this.prisma.contentPiece.create({
      data: {
        organizationId: orgId,
        sourceId: piece.sourceId,
        kind: piece.kind,
        status: piece.status,
        language: piece.language,
        title: piece.title,
        content: piece.content as Prisma.InputJsonValue,
        options: options as Prisma.InputJsonValue,
        warnings: piece.warnings as Prisma.InputJsonValue,
        usedFactIds: piece.usedFactIds as Prisma.InputJsonValue,
        edited: piece.edited,
        campaignId: piece.campaignId,
        model: piece.model,
        provider: piece.provider,
        createdById: userId,
      },
    });
    const pictures = await this.prisma.contentImage.findMany({
      where: { contentId: piece.id },
      orderBy: { position: 'asc' },
    });
    if (pictures.length) {
      await this.prisma.contentImage.createMany({
        data: pictures.map((p) => ({
          organizationId: orgId,
          contentId: copy.id,
          assetId: p.assetId,
          position: p.position,
          altText: p.altText,
        })),
      });
    }
    return this.present(copy);
  }

  async remove(orgId: string, id: string) {
    const piece = await this.find(orgId, id);
    await this.prisma.contentPiece.delete({ where: { id: piece.id } });
    return { removed: true };
  }
}
