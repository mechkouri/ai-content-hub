import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { LANGUAGES } from './content-schemas';
import { EmailsService } from './email-copy';

const emailsInput = z.object({
  sourceId: z.string().uuid(),
  type: z.enum(['welcome', 'nurture', 'cart', 'reengage']).default('welcome'),
  language: z.enum(LANGUAGES).optional(),
});

@Controller('organizations/:orgId/emails')
@UseGuards(AuthGuard, OrgAccessGuard)
export class EmailsController {
  constructor(private readonly emails: EmailsService) {}

  /** An email sequence from one document's confirmed details. Nothing is saved or sent. */
  @Post()
  @RequirePermission('ai:use')
  write(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.emails.generate(orgId, req.user.id, parseBody(emailsInput, body));
  }
}
