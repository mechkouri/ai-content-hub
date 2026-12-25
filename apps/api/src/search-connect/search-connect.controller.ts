import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { SearchConnectService, SearchProvider } from './search-connect.service';

const website = z.string().trim().max(2000).optional();
const bingInput = z.object({
  apiKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{16,128}$/, 'This does not look like a Bing API key.'),
  website,
});
const signInInput = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(1).max(2000),
  website,
});

const provider = (name: string): SearchProvider => {
  if (name !== 'google' && name !== 'bing') throw new NotFoundException('Not found');
  return name;
};

@Controller('organizations/:orgId/search-connections')
@UseGuards(AuthGuard, OrgAccessGuard)
export class SearchConnectController {
  constructor(private readonly connections: SearchConnectService) {}

  @Get()
  @RequirePermission('content:read')
  status(@Param('orgId') orgId: string) {
    return this.connections.status(orgId);
  }

  @Post('bing')
  @RequirePermission('channel:write')
  bing(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const b = parseBody(bingInput, body);
    return this.connections.connectBing(orgId, req.user.id, b.apiKey, b.website);
  }

  @Post(':provider/start')
  @RequirePermission('channel:write')
  start(
    @Param('orgId') orgId: string,
    @Param('provider') name: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.connections.signInStart(orgId, req.user.id, provider(name));
  }

  @Post(':provider/finish')
  @RequirePermission('channel:write')
  finish(
    @Param('orgId') orgId: string,
    @Param('provider') name: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const b = parseBody(signInInput, body);
    return this.connections.signInFinish(
      orgId,
      req.user.id,
      provider(name),
      b.code,
      b.state,
      b.website,
    );
  }

  @Get(':provider/searches')
  @RequirePermission('content:read')
  searches(@Param('orgId') orgId: string, @Param('provider') name: string) {
    return this.connections.searches(orgId, provider(name));
  }

  @Get('google/pages')
  @RequirePermission('content:read')
  pages(@Param('orgId') orgId: string) {
    return this.connections.pages(orgId);
  }

  @Delete(':provider')
  @RequirePermission('channel:write')
  disconnect(@Param('orgId') orgId: string, @Param('provider') name: string) {
    return this.connections.disconnect(orgId, provider(name));
  }
}
