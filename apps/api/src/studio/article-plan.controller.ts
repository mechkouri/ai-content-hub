import { Body, Controller, Delete, Get, Param, Patch, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { ArticlePlanService } from './article-plan.service';
import { ArticlePlanWorker } from './article-plan.worker';
import { LANGUAGES } from './content-schemas';

const planInput = z.object({
  sourceId: z.string().uuid(),
  language: z.enum(LANGUAGES),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(150),
        instructions: z.string().trim().max(500).default(''),
      }),
    )
    .min(1)
    .max(30),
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

  @Delete()
  @RequirePermission('content:write')
  remove(@Param('orgId') orgId: string) {
    return this.plans.remove(orgId);
  }
}
