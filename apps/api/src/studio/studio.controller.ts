import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { parseBody } from '../common/parse';
import { OrgAccessGuard, RequirePermission } from '../organizations/org-access.guard';
import { ApprovalsService } from './approvals.service';
import { KINDS, LANGUAGES, optionsSchema } from './content-schemas';
import { SOCIAL_KINDS } from './manual-post';
import { ImagesService } from './images.service';
import { SEO_FIELDS } from './seo-assist';
import { ScheduleService } from './schedule.service';
import { ShareService } from './share.service';
import { OriginalityService } from './originality';
import { StudioService } from './studio.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (id: string) => {
  if (!UUID.test(id)) throw new NotFoundException('Not found');
  return id;
};

const generateSchema = z.object({
  sourceId: z.string().uuid(),
  kind: z.enum(KINDS),
  options: optionsSchema.default({}),
});
const seoSuggestInput = z.object({
  field: z.enum(SEO_FIELDS),
  keyword: z.string().trim().max(80).nullable().optional(),
  content: z.record(z.unknown()).optional(),
});
const translateSchema = z.object({ language: z.enum(LANGUAGES) });
// The focus keyword belongs to an article's SEO and can be changed with the text.
const updateSchema = z.object({
  content: z.record(z.unknown()),
  primaryKeyword: z.string().trim().max(80).nullable().optional(),
});
const postedSchema = z.object({ posted: z.boolean() });
const commentSchema = z.object({ comment: z.string().trim().max(1000).optional() });
const changesSchema = z.object({ comment: z.string().trim().min(3).max(1000) });
const listSchema = z.object({
  sourceId: z.string().uuid().optional(),
  approvalStatus: z.enum(['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED']).optional(),
  kind: z.enum(KINDS).optional(),
  campaignId: z.string().uuid().optional(),
  scheduledFrom: z.coerce.date().optional(),
  scheduledTo: z.coerce.date().optional(),
});
const rewriteSectionSchema = z.object({
  content: z.record(z.unknown()),
  section: z.number().int().min(0).max(30),
  instruction: z.string().trim().max(200).optional(),
});
const originalityBody = z.object({ content: z.record(z.unknown()).optional() });
const altSchema = z.object({ altText: z.string().max(500) });
const fromDesignSchema = z.object({
  sourceId: z.string().uuid(),
  kind: z.enum(SOCIAL_KINDS),
  language: z.enum(LANGUAGES),
  text: z.string().trim().min(1).max(3000),
  assetId: z.string().uuid(),
  alt: z.string().trim().max(200).optional(),
});
const attachSchema = z.object({ assetId: z.string().uuid() });
const drawSchema = z.object({ prompt: z.string().trim().min(3).max(500).optional() });
const textPictureSchema = z.object({ prompt: z.string().trim().min(3).max(500) });
const scheduleSchema = z.object({ scheduledFor: z.coerce.date() });

@Controller('organizations/:orgId/content')
@UseGuards(AuthGuard, OrgAccessGuard)
export class StudioController {
  constructor(
    private readonly studio: StudioService,
    private readonly approvals: ApprovalsService,
    private readonly schedule: ScheduleService,
    private readonly images: ImagesService,
    private readonly shares: ShareService,
    private readonly originalityCheck: OriginalityService,
  ) {}

  /** How much of the text already appears in the organization's other pieces or its source. Saves nothing. */
  @Post(':id/originality')
  @RequirePermission('content:read')
  originality(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.originalityCheck.check(orgId, uuid(id), parseBody(originalityBody, body).content);
  }

  @Post(':id/site-links')
  @RequirePermission('content:write')
  siteLinks(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.studio.siteLinks(orgId, uuid(id), parseBody(updateSchema, body).content);
  }

  @Post(':id/answer-boxes')
  @RequirePermission('ai:use')
  answerBoxes(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const { content } = parseBody(updateSchema, body);
    return this.studio.answerBoxes(orgId, req.user.id, uuid(id), content);
  }

  @Post(':id/clearer')
  @RequirePermission('ai:use')
  clearer(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const { content } = parseBody(updateSchema, body);
    return this.studio.clearer(orgId, req.user.id, uuid(id), content);
  }

  @Post(':id/rewrite-section')
  @RequirePermission('ai:use')
  rewriteSection(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const { content, section, instruction } = parseBody(rewriteSectionSchema, body);
    return this.studio.rewriteSection(orgId, req.user.id, uuid(id), content, section, instruction);
  }

  @Post(':id/summary-table')
  @RequirePermission('ai:use')
  summaryTable(
    @Param('orgId') orgId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const { content } = parseBody(updateSchema, body);
    return this.studio.summaryTable(orgId, req.user.id, uuid(id), content);
  }

  @Post(':id/confirm-link')
  @RequirePermission('content:write')
  confirmLink(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: unknown) {
    const url = (body as { url?: unknown } | null)?.url;
    return this.studio.confirmLink(orgId, uuid(id), typeof url === 'string' ? url : '');
  }

  @Post(':id/share')
  @RequirePermission('content:write')
  share(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.shares.enable(orgId, uuid(id));
  }

  @Delete(':id/share')
  @RequirePermission('content:write')
  unshare(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.shares.disable(orgId, uuid(id));
  }

  /** A post written by hand next to a design picture from the media library: saved as a draft with the picture. */
  @Post('from-design')
  @RequirePermission('content:write')
  async fromDesign(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const b = parseBody(fromDesignSchema, body);
    const post = await this.studio.createManualPost(orgId, req.user.id, b);
    await this.images.attach(orgId, post.piece.id, b.assetId, req.user.id, undefined, b.alt);
    return post;
  }

  @Post('generate')
  @RequirePermission('content:write')
  generate(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.studio.generate(orgId, req.user.id, parseBody(generateSchema, body));
  }

  @Get()
  @RequirePermission('content:read')
  list(@Param('orgId') orgId: string, @Query() query: unknown) {
    return this.studio.list(orgId, parseBody(listSchema, query));
  }

  @Get(':id')
  @RequirePermission('content:read')
  detail(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.studio.detail(orgId, uuid(id));
  }

  @Post(':id/translate')
  @RequirePermission('content:write')
  translate(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.studio.translate(
      orgId,
      req.user.id,
      uuid(id),
      parseBody(translateSchema, body).language,
    );
  }

  /** Dry run of an edit: returns the claim warnings (and, for articles, the SEO checks) without saving. */
  @Post(':id/check')
  @RequirePermission('content:read')
  check(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: unknown) {
    const b = parseBody(updateSchema, body);
    return this.studio.check(orgId, uuid(id), b.content, b.primaryKeyword);
  }

  @Patch(':id')
  @RequirePermission('content:write')
  update(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const b = parseBody(updateSchema, body);
    return this.studio.update(orgId, uuid(id), b.content, req.user.id, b.primaryKeyword);
  }

  /** AI ideas for an article's SEO title, meta description or focus keyword. Nothing is saved. */
  @Post(':id/seo-suggest')
  @RequirePermission('content:write')
  seoSuggest(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.studio.seoSuggest(orgId, req.user.id, uuid(id), parseBody(seoSuggestInput, body));
  }

  /** Checks the links in an article (the draft being edited, if sent). Only public web addresses are contacted. */
  @Post(':id/check-links')
  @RequirePermission('content:write')
  checkLinks(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: any) {
    return this.studio.checkArticleLinks(orgId, uuid(id), body?.content);
  }

  /** The article as HTML for the person to paste into their own website. */
  @Post(':id/html')
  @RequirePermission('content:read')
  html(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: any) {
    return this.studio.websiteHtml(orgId, uuid(id), body?.content);
  }

  @Get(':id/reviews')
  @RequirePermission('content:read')
  reviews(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.approvals.history(orgId, uuid(id));
  }

  @Get(':id/images')
  @RequirePermission('content:read')
  listImages(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.images.list(orgId, uuid(id));
  }

  @Post(':id/images')
  @RequirePermission('content:write')
  attachImage(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.images.attach(orgId, uuid(id), parseBody(attachSchema, body).assetId, req.user.id);
  }

  @Post(':id/images/generate')
  @RequirePermission('ai:use')
  generateImage(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.images.generate(
      orgId,
      uuid(id),
      req.user.id,
      parseBody(drawSchema, body ?? {}).prompt,
    );
  }

  /** One picture for inside an article's text (saved to the media library, not attached). */
  @Post(':id/images/draw')
  @RequirePermission('ai:use')
  drawImageForText(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { prompt } = parseBody(textPictureSchema, body ?? {});
    return this.images.drawForText(orgId, uuid(id), req.user.id, prompt);
  }

  @Patch(':id/images/:assetId')
  @RequirePermission('content:write')
  describeImage(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('assetId') assetId: string,
    @Body() body: unknown,
  ) {
    return this.images.setAltText(
      orgId,
      uuid(id),
      uuid(assetId),
      req.user.id,
      parseBody(altSchema, body).altText,
    );
  }

  @Delete(':id/images/:assetId')
  @RequirePermission('content:write')
  removeImage(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('assetId') assetId: string,
  ) {
    return this.images.remove(orgId, uuid(id), uuid(assetId), req.user.id);
  }

  @Post(':id/schedule')
  @RequirePermission('content:schedule')
  scheduleContent(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { scheduledFor } = parseBody(scheduleSchema, body);
    return this.schedule.schedule(orgId, uuid(id), req.user.id, scheduledFor);
  }

  @Post(':id/unschedule')
  @RequirePermission('content:schedule')
  unschedule(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.schedule.unschedule(orgId, uuid(id));
  }

  @Post(':id/posted')
  @RequirePermission('content:schedule')
  markPosted(@Param('orgId') orgId: string, @Param('id') id: string, @Body() body: unknown) {
    const { posted } = parseBody(postedSchema, body);
    return this.schedule.markPosted(orgId, uuid(id), posted);
  }

  @Post(':id/submit')
  @RequirePermission('content:write')
  submit(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { comment } = parseBody(commentSchema, body ?? {});
    return this.approvals.submit(orgId, uuid(id), req.user.id, comment);
  }

  @Post(':id/withdraw')
  @RequirePermission('content:write')
  withdraw(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { comment } = parseBody(commentSchema, body ?? {});
    return this.approvals.withdraw(orgId, uuid(id), req.user.id, req.membership!.role, comment);
  }

  @Post(':id/approve')
  @RequirePermission('content:review')
  approve(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { comment } = parseBody(commentSchema, body ?? {});
    return this.approvals.approve(orgId, uuid(id), req.user.id, comment);
  }

  @Post(':id/request-changes')
  @RequirePermission('content:review')
  requestChanges(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { comment } = parseBody(changesSchema, body);
    return this.approvals.requestChanges(orgId, uuid(id), req.user.id, comment);
  }

  @Post(':id/duplicate')
  @RequirePermission('content:write')
  duplicate(
    @Param('orgId') orgId: string,
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.studio.duplicate(orgId, req.user.id, uuid(id));
  }

  @Delete(':id')
  @RequirePermission('content:write')
  remove(@Param('orgId') orgId: string, @Param('id') id: string) {
    return this.studio.remove(orgId, uuid(id));
  }
}
