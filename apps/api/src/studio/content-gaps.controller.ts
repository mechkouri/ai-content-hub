import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { ContentGapsService } from './content-gaps';
import { LANGUAGES } from './content-schemas';

const gapsInput = z.object({
  competitors: z.array(z.string().url().max(300)).min(1).max(3),
  language: z.enum(LANGUAGES).optional(),
});

@Controller('organizations/:orgId/content-gaps')
@UseGuards(AuthGuard, OrgAccessGuard)
export class ContentGapsController {
  constructor(private readonly gaps: ContentGapsService) {}

  /** Article ideas competitors cover and this site does not. Reads public sitemaps; saves nothing. */
  @Post()
  @RequirePermission('ai:use')
  find(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.gaps.find(orgId, req.user.id, parseBody(gapsInput, body));
  }
}
