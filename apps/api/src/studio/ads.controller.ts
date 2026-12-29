import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { AdsService } from './ad-copy';
import { LANGUAGES } from './content-schemas';

const adsInput = z.object({
  sourceId: z.string().uuid(),
  goal: z.enum(['sales', 'leads', 'traffic']).default('leads'),
  language: z.enum(LANGUAGES).optional(),
});

@Controller('organizations/:orgId/ads')
@UseGuards(AuthGuard, OrgAccessGuard)
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  /** Google and Meta ad lines from one document's confirmed details. Nothing is saved. */
  @Post()
  @RequirePermission('ai:use')
  write(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.ads.generate(orgId, req.user.id, parseBody(adsInput, body));
  }
}
