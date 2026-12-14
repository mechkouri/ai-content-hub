import { Controller, Get, Header, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ShareService } from './share.service';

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
