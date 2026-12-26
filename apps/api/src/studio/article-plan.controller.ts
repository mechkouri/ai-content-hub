import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { ArticlePlanService, SOCIAL_KINDS } from './article-plan.service';
import { ArticlePlanWorker } from './article-plan.worker';
import { LANGUAGES } from './content-schemas';

export const planInput = z.object({
  sourceId: z.string().uuid(),
  language: z.enum(LANGUAGES),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(150),
        instructions: z.string().trim().max(500).default(''),
        keyword: z.string().trim().max(80).optional(),
        metaTitle: z.string().trim().max(90).optional(),
        metaDescription: z.string().trim().max(200).optional(),
        /** This row's own facts; without it, the calendar's document. */
        sourceId: z.string().uuid().optional(),
        /** Posts announcing the article, written right after it. */
        social: z.array(z.enum(SOCIAL_KINDS)).max(3).optional(),
        /** Check the article and approve it when it passes. */
        autoApprove: z.boolean().optional(),
        /** Draw a cover picture for the article. */
        cover: z.boolean().optional(),
        /** UTC time of day the article is written. */
        time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .optional(),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .refine((d) => !Number.isNaN(Date.parse(d)))
          .optional(),
      }),
    )
    .min(1)
    .max(60),
});
const suggestInput = z.object({
  language: z.enum(LANGUAGES),
  titles: z.array(z.string().trim().min(3).max(150)).min(1).max(30),
});

@Controller('organizations/:orgId/article-plan')
@UseGuards(AuthGuard, OrgAccessGuard)
export class ArticlePlanController {
  constructor(
    private readonly plans: ArticlePlanService,
    private readonly worker: ArticlePlanWorker,
  ) {}

  @Get()
  @RequirePermission('content:read')
  async get(@Param('orgId') orgId: string) {
    return { plan: await this.plans.get(orgId) };
  }

  /** Keyword and meta tags for titles, in one AI generation. Saves nothing. */
  @Post('suggest')
  @RequirePermission('ai:use')
  suggest(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const { titles, language } = parseBody(suggestInput, body);
    return this.plans.suggest(orgId, req.user.id, titles, language);
  }

  @Put()
  @RequirePermission('ai:use')
  async save(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const plan = await this.plans.save(orgId, req.user.id, parseBody(planInput, body));
    // The first draft does not wait for the timer, and the request does not wait for the draft.
    if (process.env.NODE_ENV !== 'test') void this.worker.tick();
    return { plan };
  }

  @Patch()
  @RequirePermission('content:write')
  async toggle(@Param('orgId') orgId: string, @Body() body: unknown) {
    const { enabled } = parseBody(z.object({ enabled: z.boolean() }), body);
    return { plan: await this.plans.setEnabled(orgId, enabled) };
  }

  @Post('run-now')
  @RequirePermission('ai:use')
  async runNow(@Param('orgId') orgId: string) {
    const { started } = await this.plans.runNow(orgId);
    return { started };
  }

  @Delete()
  @RequirePermission('content:write')
  remove(@Param('orgId') orgId: string) {
    return this.plans.remove(orgId);
  }
}
