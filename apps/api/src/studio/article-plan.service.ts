import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../prisma/prisma.service';
import { cleanMetaIdeas, metaIdeasPrompt, metaIdeasSchema } from './meta-ideas';
import { Language, optionsSchema } from './content-schemas';
import { ApprovalsService } from './approvals.service';
import { ImagesService } from './images.service';
import { approvalGate, postGate } from './auto-approve';
import { StudioService } from './studio.service';

export const EVERY_DAYS = 7;
const MAX_TRIES = 3;
const DAY = 86_400_000;
/** How long a draft being written is held. A server that stops meanwhile only delays it this long. */
const HOLD_MS = 3_600_000;

export interface PlanRow {
  title: string;
  instructions: string;
  keyword?: string;
  metaTitle?: string;
  metaDescription?: string;
  /** YYYY-MM-DD. Rows without one are written a week apart. */
  date?: string;
  /** UTC time of day (HH:MM) the article is written; without one, 06:00. */
  time?: string;
  /** This row's own facts; without it, the plan's document. */
  sourceId?: string;
  /** Posts announcing the article, written right after it. */
  social?: SocialKind[];
  /** Check the article when it is written and approve it if it passes, so the workflow rules can publish it. */
  autoApprove?: boolean;
  /** Draw a cover picture from the article's own image idea. On unless a row says `false`. */
  cover?: boolean;
}

export const SOCIAL_KINDS = ['INSTAGRAM', 'FACEBOOK', 'LINKEDIN'] as const;
export type SocialKind = (typeof SOCIAL_KINDS)[number];

export interface PlanItem extends PlanRow {
  status: 'pending' | 'done' | 'failed';
  tries?: number;
  contentId?: string;
  posts?: { kind: SocialKind; id: string; approval?: 'approved' | 'held' }[];
  postsFailed?: SocialKind[];
  /** What the automatic check did: approved, or held for a person to read. */
  approval?: 'approved' | 'held';
  /** Whether the cover picture was drawn (it is best effort: the article is kept either way). */
  coverAdded?: boolean;
  /** Why the picture could not be drawn, so the person sees it instead of an article with no picture. */
  coverError?: string;
}

export interface ArticlePlanInput {
  sourceId: string;
  language: Language;
  items: PlanRow[];
}

/** The morning of the planned day. */
const dayOf = (date: string, time = '06:00') => new Date(`${date}T${time}:00Z`);
const later = (a: Date, b: Date) => (a > b ? a : b);

/**
 * Writes one article on each planned day (or one a week) from the titles of a strategy. It only ever writes drafts, through the same code as the
 * button (facts check included): a person still reviews, approves and publishes.
 */
@Injectable()
export class ArticlePlanService {
  private readonly log = new Logger(ArticlePlanService.name);

  /** Plans being written by a click, so a second click cannot start the same article. */
  private readonly writing = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly studio: StudioService,
    private readonly ai: AiService,
    private readonly approvals: ApprovalsService,
    private readonly images: ImagesService,
  ) {}

  get(orgId: string) {
    return this.prisma.articlePlan.findUnique({ where: { organizationId: orgId } });
  }

  /** One plan per organization: saving a new one replaces it. */
  async save(orgId: string, userId: string, input: ArticlePlanInput, now = new Date()) {
    const wanted = new Set([input.sourceId, ...input.items.flatMap((i) => i.sourceId ?? [])]);
    for (const id of wanted) {
      const source = await this.prisma.source.findFirst({
        where: { id, organizationId: orgId },
        select: { id: true },
      });
      if (!source) throw new NotFoundException('Document not found');
    }
    // Saving the table again keeps what was already written.
    const before = ((await this.get(orgId))?.items ?? []) as unknown as PlanItem[];
    const items: PlanItem[] = input.items.map((row) => {
      const done = before.find((i) => i.status === 'done' && i.title === row.title);
      return done
        ? {
            ...row,
            status: 'done',
            contentId: done.contentId,
            posts: done.posts,
            postsFailed: done.postsFailed,
            approval: done.approval,
            coverAdded: done.coverAdded,
            coverError: done.coverError,
          }
        : { ...row, status: 'pending' };
    });
    items.sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
    const first = items.find((i) => i.status === 'pending');
    const data = {
      sourceId: input.sourceId,
      language: input.language,
      items: items as unknown as Prisma.InputJsonValue,
      enabled: !!first,
      nextRunAt: first?.date ? later(dayOf(first.date, first.time), now) : now,
      lastError: null,
      createdById: userId,
    };
    return this.prisma.articlePlan.upsert({
      where: { organizationId: orgId },
      create: { ...data, organizationId: orgId },
      update: data,
    });
  }

  async suggest(orgId: string, userId: string, titles: string[], language: Language) {
    const out = await this.ai.generateJson(
      { orgId, userId },
      {
        step: 'write',
        ...metaIdeasPrompt(titles, language),
        temperature: 0.4,
        schema: metaIdeasSchema,
      },
    );
    return { rows: cleanMetaIdeas(titles, out.data as Parameters<typeof cleanMetaIdeas>[1]) };
  }

  async setEnabled(orgId: string, enabled: boolean) {
    const { count } = await this.prisma.articlePlan.updateMany({
      where: { organizationId: orgId },
      data: { enabled },
    });
    if (!count) throw new NotFoundException('Not found');
    return this.get(orgId);
  }

  async remove(orgId: string) {
    await this.prisma.articlePlan.deleteMany({ where: { organizationId: orgId } });
    return { ok: true };
  }

  /**
   * Writes the next waiting article now, without waiting for its day. It answers as soon as the work has begun,
   * because writing takes a while; `finished` is for tests. The same claim as the timer is used, so the timer and
   * a click can never write the same article twice, and the next article still waits for tomorrow.
   */
  async runNow(orgId: string, now = new Date()) {
    const plan = await this.prisma.articlePlan.findUnique({ where: { organizationId: orgId } });
    if (!plan) throw new NotFoundException('Not found');
    if (!plan.enabled) throw new ConflictException('The autopilot is stopped. Start it first.');
    if (!(plan.items as unknown as PlanItem[]).some((i) => i.status === 'pending')) {
      throw new ConflictException('No article is waiting.');
    }
    // A second click while one is being written finds it taken.
    if (this.writing.has(plan.id))
      throw new ConflictException('An article is already being written.');
    this.writing.add(plan.id);
    let claim: { count: number };
    try {
      claim = await this.prisma.articlePlan.updateMany({
        where: { id: plan.id, enabled: true, nextRunAt: { lte: plan.nextRunAt } },
        data: { nextRunAt: new Date(now.getTime() + HOLD_MS) },
      });
    } catch (e) {
      this.writing.delete(plan.id);
      throw e;
    }
    if (!claim.count) {
      this.writing.delete(plan.id);
      throw new ConflictException('An article is already being written.');
    }
    const finished = this.write(plan, now)
      .then(() => undefined)
      .catch((e) =>
        this.log.error(`Article plan ${plan.id} failed: ${e instanceof Error ? e.message : e}`),
      )
      .finally(() => this.writing.delete(plan.id));
    return { started: true as const, finished };
  }

  async runDue(now = new Date()) {
    const due = await this.prisma.articlePlan.findMany({
      where: { enabled: true, nextRunAt: { lte: now } },
      take: 5,
    });
    for (const plan of due) {
      // Claimed first, so two runs at the same moment never write the same article twice.
      const claim = await this.prisma.articlePlan.updateMany({
        where: { id: plan.id, enabled: true, nextRunAt: { lte: now } },
        data: { nextRunAt: new Date(now.getTime() + HOLD_MS) },
      });
      if (claim.count) {
        await this.write(plan, now).catch((e) =>
          this.log.error(`Article plan ${plan.id} failed: ${e instanceof Error ? e.message : e}`),
        );
      }
    }
  }

  private async write(
    plan: {
      id: string;
      organizationId: string;
      createdById: string;
      sourceId: string;
      language: string;
      items: unknown;
    },
    now: Date,
  ) {
    const stop = (data: Prisma.ArticlePlanUpdateInput) =>
      this.prisma.articlePlan.update({ where: { id: plan.id }, data });
    const member = await this.prisma.membership.findFirst({
      where: { organizationId: plan.organizationId, userId: plan.createdById },
    });
    if (!member) return stop({ enabled: false });
    const items = (plan.items as PlanItem[]).map((i) => ({ ...i }));
    // Articles still waiting for a person that lost their picture get another try first.
    for (const old of items) {
      if (
        old.status === 'done' &&
        old.contentId &&
        old.cover !== false &&
        old.coverAdded === false &&
        old.approval !== 'approved'
      ) {
        const cover = await this.addCover(plan, old.contentId);
        old.coverAdded = cover.ok;
        old.coverError = cover.error;
      }
    }
    const item = items.find((i) => i.status === 'pending');
    if (!item) return stop({ items: items as unknown as Prisma.InputJsonValue, enabled: false });

    let lastError: string | null = null;
    try {
      const noFigures = (s: string) =>
        s
          .replace(/\p{Nd}+/gu, '')
          .replace(/\s+/g, ' ')
          .trim();
      const made = await this.studio.generate(plan.organizationId, plan.createdById, {
        sourceId: item.sourceId || plan.sourceId,
        kind: 'ARTICLE',
        options: optionsSchema.parse({
          language: plan.language,
          voice: 'natural',
          primaryKeyword: (item.keyword || item.title).slice(0, 80),
          seoTitle: item.metaTitle?.slice(0, 90) || undefined,
          metaDescription: item.metaDescription?.slice(0, 200) || undefined,
          instructions: noFigures(`${item.title}. ${item.instructions}`).slice(0, 500),
        }),
      });
      item.status = 'done';
      item.contentId = made.piece.id;
      // The picture comes first, so the approval (and the publishing it triggers) sees the finished article.
      let coverFailed = false;
      if (item.cover !== false) {
        const cover = await this.addCover(plan, made.piece.id);
        item.coverAdded = cover.ok;
        item.coverError = cover.error;
        coverFailed = !cover.ok;
      }
      // An article whose picture is missing is not sent out on its own: a person decides.
      if (item.autoApprove) {
        item.approval = coverFailed ? 'held' : await this.checkAndApprove(plan, made);
      }
      lastError = await this.writePosts(plan, item, noFigures, item.approval === 'approved');
      if (coverFailed) lastError ??= `The picture could not be drawn: ${item.coverError}`;
    } catch (e) {
      lastError = e instanceof Error ? e.message : 'The article could not be written.';
      item.tries = (item.tries ?? 0) + 1;
      if (item.tries >= MAX_TRIES) item.status = 'failed';
    }
    // A dated row waits for its day, never two on the same one.
    const next = items.find((i) => i.status === 'pending');
    const nextDay = new Date(now.getTime() + DAY).toISOString().slice(0, 10);
    const tomorrow = dayOf(nextDay, next?.time);
    return stop({
      items: items as unknown as Prisma.InputJsonValue,
      lastError,
      enabled: items.some((i) => i.status === 'pending'),
      ...(lastError && item.status !== 'done'
        ? { nextRunAt: new Date(now.getTime() + DAY) }
        : next?.date
          ? { nextRunAt: later(dayOf(next.date, next.time), tomorrow) }
          : { nextRunAt: new Date(now.getTime() + EVERY_DAYS * DAY) }),
    });
  }

  /**
   * Best effort: a picture that cannot be drawn (daily limit, provider down) never costs the article. It is tried
   * twice, and the reason is kept so it can be shown.
   */
  private async addCover(
    plan: { organizationId: string; createdById: string },
    contentId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    let error = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.images.generate(plan.organizationId, contentId, plan.createdById);
        return { ok: true };
      } catch (e) {
        error = (e instanceof Error ? e.message : String(e)).slice(0, 200);
        this.log.warn(`Cover picture failed: ${error}`);
      }
    }
    return { ok: false, error };
  }

  /**
   * Checks a written article and approves it when it passes, so the workflow rules publish it. An article that
   * does not pass, or whose approval fails, stays a draft for a person: the article itself is never lost.
   */
  private async checkAndApprove(
    plan: { organizationId: string; createdById: string },
    made: Parameters<typeof approvalGate>[0] & { piece: { id: string } },
  ): Promise<'approved' | 'held'> {
    if (!approvalGate(made).ok) return 'held';
    return this.approve(plan, made.piece.id);
  }

  private async approve(
    plan: { organizationId: string; createdById: string },
    id: string,
  ): Promise<'approved' | 'held'> {
    try {
      await this.approvals.submit(
        plan.organizationId,
        id,
        plan.createdById,
        'Checked automatically by the blog plan.',
      );
      await this.approvals.approve(
        plan.organizationId,
        id,
        plan.createdById,
        'Approved automatically: it passed the quality check.',
      );
      return 'approved';
    } catch (e) {
      this.log.warn(`Automatic approval failed: ${e instanceof Error ? e.message : e}`);
      return 'held';
    }
  }

  /**
   * The posts announcing a written article. One that fails does not undo the article; it is named so the person
   * can write it by hand. Returns the first error, if any.
   */
  private async writePosts(
    plan: { organizationId: string; createdById: string; sourceId: string; language: string },
    item: PlanItem,
    noFigures: (s: string) => string,
    approveToo = false,
  ): Promise<string | null> {
    let error: string | null = null;
    item.posts = [];
    item.postsFailed = [];
    for (const kind of item.social ?? []) {
      try {
        const made = await this.studio.generate(plan.organizationId, plan.createdById, {
          sourceId: item.sourceId || plan.sourceId,
          kind,
          options: optionsSchema.parse({
            language: plan.language,
            style: 'informative',
            tone: 'friendly',
            length: 'short',
            instructions: noFigures(
              `The post announces our new article titled "${item.title}". Invite people to read it.`,
            ).slice(0, 500),
          }),
        });
        const post: NonNullable<PlanItem['posts']>[number] = { kind, id: made.piece.id };
        // Posts follow their article: once it is approved by itself, so are the posts that pass the check.
        if (approveToo) {
          post.approval = postGate(made).ok ? await this.approve(plan, made.piece.id) : 'held';
        }
        item.posts.push(post);
      } catch (e) {
        item.postsFailed.push(kind);
        error ??= e instanceof Error ? e.message : 'A post could not be written.';
      }
    }
    return error;
  }
}
