import { Body, Controller, Get, Header, Param, Post, Res } from '@nestjs/common';
import { z } from 'zod';
import { parseBody } from '../common/parse';
import type { Response } from 'express';
import { ShareService } from './share.service';

export const decisionSchema = z
  .object({
    decision: z.enum(['approve', 'changes']),
    name: z.string().trim().min(1).max(80),
    comment: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.decision === 'approve' || !!v.comment, {
    message: 'Say what to change',
    path: ['comment'],
  });

/** Public on purpose: the unguessable token in the address is the permission. */
@Controller('shared')
export class SharedController {
  constructor(private readonly shares: ShareService) {}

  @Get(':token')
  // Not kept anywhere, so switching a link off takes effect at once.
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  read(@Param('token') token: string) {
    return this.shares.read(token);
  }

  @Get(':token/review')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  review(@Param('token') token: string) {
    return this.shares.review(token);
  }

  @Post(':token/decision')
  @Header('Cache-Control', 'no-store')
  decide(@Param('token') token: string, @Body() body: unknown) {
    return this.shares.decide(token, parseBody(decisionSchema, body));
  }

  @Get(':token/pictures/:assetId')
  async picture(
    @Param('token') token: string,
    @Param('assetId') assetId: string,
    @Res() res: Response,
  ) {
    const { asset, data } = await this.shares.picture(token, assetId);
    res.set({
      'Content-Type': asset.mimeType,
      'Content-Length': String(data.length),
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'private, max-age=300',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    res.send(data);
  }
}
