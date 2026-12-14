import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { PhotoPickService } from './photo-pick.service';
import { MAX_IDEAS } from './photo-words';
import { PhotoWordsService } from './photo-words.service';
import { StockImagesService } from './stock-images.service';

const searchSchema = z.object({
  q: z.string().trim().min(2).max(100),
  provider: z.enum(['openverse', 'pexels', 'pixabay']).default('openverse'),
  page: z.coerce.number().int().min(1).max(50).default(1),
});
const wordsSchema = z.object({
  ideas: z.array(z.string().trim().min(1).max(600)).min(1).max(MAX_IDEAS),
  language: z.enum(['en', 'fr', 'ar']).default('en'),
});
const nameSchema = z.object({
  assetId: z.string().uuid(),
  language: z.enum(['en', 'fr', 'ar']).default('en'),
});
const importSchema = z.object({
  imageUrl: z.string().trim().url().max(2000),
  title: z.string().trim().max(200).default(''),
});

@Controller('organizations/:orgId/stock-images')
@UseGuards(AuthGuard, OrgAccessGuard)
export class StockImagesController {
  constructor(
    private readonly stock: StockImagesService,
    private readonly words: PhotoWordsService,
    private readonly own: PhotoPickService,
  ) {}

  @Get('providers')
  @RequirePermission('media:write')
  providers() {
    return this.stock.providers();
  }

  @Get()
  @RequirePermission('media:write')
  search(@Query() query: unknown) {
    const q = parseBody(searchSchema, query);
    return this.stock.search(q.provider, q.q, q.page);
  }

  /** Search words for the pictures of an article (one AI generation for all of them). */
  @Post('words')
  @RequirePermission('media:write')
  async photoWords(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const b = parseBody(wordsSchema, body);
    return this.words.words(orgId, req.user.id, b.ideas, b.language);
  }

  /** The client's own photo for each picture of an article (one AI generation for all of them). */
  @Post('pick-own')
  @RequirePermission('media:read')
  pickOwn(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const b = parseBody(wordsSchema, body);
    return this.own.pick(orgId, req.user.id, b.ideas, b.language);
  }

  /** Names one of the client's photos after what it shows (one AI generation). */
  @Post('name-photo')
  @RequirePermission('media:write')
  namePhoto(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const b = parseBody(nameSchema, body);
    return this.own.describe(orgId, req.user.id, b.assetId, b.language);
  }

  @Post('import')
  @RequirePermission('media:write')
  import(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const b = parseBody(importSchema, body);
    return this.stock.import(orgId, req.user.id, b);
  }
}
