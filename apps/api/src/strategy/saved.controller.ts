import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { savedInput, SavedService } from './saved.service';

@Controller('organizations/:orgId/seo/saved')
@UseGuards(AuthGuard, OrgAccessGuard)
export class SavedController {
  constructor(private readonly saved: SavedService) {}

  @Get()
  list(@Param('orgId') orgId: string) {
    return this.saved.list(orgId);
  }

  @Put()
  @RequirePermission('content:write')
  put(@Param('orgId') orgId: string, @Body() body: unknown) {
    const { key, value } = parseBody(savedInput, body);
    return this.saved.put(orgId, key, value);
  }
}
