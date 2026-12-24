import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { LANGUAGES } from '../studio/content-schemas';
import { StrategyService } from './strategy.service';

const website = z.string().trim().url().max(2000);
const planInput = z.object({
  business: z.string().trim().min(10).max(600),
  location: z.string().trim().max(100).optional(),
  audience: z.string().trim().max(150).optional(),
  website: website.optional(),
  sourceId: z.string().uuid().optional(),
  competitors: z.array(website).max(3).optional(),
  searches: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  language: z.enum(LANGUAGES),
});
const ideasInput = z.object({
  business: z.string().trim().min(10).max(600),
  location: z.string().trim().max(100).optional(),
  audience: z.string().trim().max(150).optional(),
  language: z.enum(LANGUAGES),
  knownTitles: z.array(z.string().trim().max(200)).max(60),
  knownKeywords: z.array(z.string().trim().max(100)).max(60),
  searches: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
});
const auditInput = z.object({ website });
const briefInput = z.object({
  keyword: z.string().trim().min(2).max(80),
  language: z.enum(LANGUAGES),
  business: z.string().trim().max(600).optional(),
  competitorUrl: website.optional(),
  competitorTitle: z.string().trim().max(200).optional(),
  competitorSummary: z.string().trim().max(600).optional(),
});
const keyword = z.string().trim().min(2).max(200);
const snippetInput = z.object({
  website,
  language: z.enum(LANGUAGES),
  keyword: keyword.optional(),
});
const pageInput = z.object({ website, query: keyword });
const compareInput = z.object({ website: website.optional(), competitor: website, query: keyword });

@Controller('organizations/:orgId/seo')
@UseGuards(AuthGuard, OrgAccessGuard)
export class StrategyController {
  constructor(private readonly strategy: StrategyService) {}

  /** Keyword groups and a blog plan. Uses one AI generation. */
  @Post('plan')
  @RequirePermission('content:write')
  plan(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.strategy.plan(orgId, req.user.id, parseBody(planInput, body));
  }

  /** More blog ideas for an existing plan. Uses one AI generation. */
  @Post('more-ideas')
  @RequirePermission('content:write')
  moreIdeas(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.strategy.moreIdeas(orgId, req.user.id, parseBody(ideasInput, body));
  }

  /** Title, description, related keywords and an outline for one article. Uses one or two AI generations. */
  @Post('brief')
  @RequirePermission('content:write')
  brief(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.strategy.brief(orgId, req.user.id, parseBody(briefInput, body));
  }

  /** Website check only. Uses no AI generation. */
  @Post('audit')
  @RequirePermission('content:write')
  audit(@Body() body: unknown) {
    return this.strategy.audit(parseBody(auditInput, body).website);
  }

  /** Your page beside the one above you. No AI. */
  @Post('compare')
  @RequirePermission('content:write')
  compare(@Body() body: unknown) {
    const input = parseBody(compareInput, body);
    return this.strategy.compare(input.query, input.competitor, input.website);
  }

  /** A better title and description for one page. Uses one AI generation. */
  @Post('page-snippet')
  @RequirePermission('content:write')
  snippet(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseBody(snippetInput, body);
    return this.strategy.suggestSnippet(
      orgId,
      req.user.id,
      input.website,
      input.language,
      input.keyword,
    );
  }

  /** A description for the pictures of one page that have none. One AI generation per picture, four at most. */
  @Post('picture-text')
  @RequirePermission('content:write')
  pictureText(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const input = parseBody(snippetInput, body);
    return this.strategy.describePictures(orgId, req.user.id, input.website, input.language);
  }

  /** Questions and answers for one page. Uses one AI generation. */
  @Post('page-faq')
  @RequirePermission('content:write')
  faq(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseBody(snippetInput, body);
    return this.strategy.suggestFaq(
      orgId,
      req.user.id,
      input.website,
      input.language,
      input.keyword,
    );
  }

  /** Where on the same site to add a link to a page. No AI. */
  @Post('internal-links')
  @RequirePermission('content:write')
  links(@Body() body: unknown) {
    const input = parseBody(pageInput, body);
    return this.strategy.internalLinks(input.website, input.query);
  }

  /** Which page of the website a search is about. Uses no AI generation. */
  @Post('find-page')
  @RequirePermission('content:write')
  findPage(@Body() body: unknown) {
    const { website: url, query } = parseBody(pageInput, body);
    return this.strategy.pageFor(url, query);
  }

  /** What one page is missing for one search. Uses no AI generation. */
  @Post('check-page')
  @RequirePermission('content:write')
  checkPage(@Body() body: unknown) {
    const { website: url, query } = parseBody(pageInput, body);
    return this.strategy.checkPage(url, query);
  }

  /** Checks up to ten pages of the website. Uses no AI generation. */
  @Post('audit-site')
  @RequirePermission('content:write')
  auditSite(@Body() body: unknown) {
    return this.strategy.auditSite(parseBody(auditInput, body).website);
  }
}
