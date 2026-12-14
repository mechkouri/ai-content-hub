import {
  BadRequestException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import { detectImageType } from '../storage/image-type';
import {
  FetchFailedError,
  isAllowedByRobots,
  safeFetchImage,
  safeFetchText,
  UnsafeUrlError,
} from '../sources/safe-fetch';
import { MAX_UPLOAD_BYTES, MediaService } from './media.service';
import { readSiteBrand, SiteBrand, stylesheetUrls } from './site-brand';

/** The four network reads this feature needs, so tests can run without a network. */
export interface SiteFetch {
  allowed(url: string): Promise<boolean>;
  page(url: string): Promise<{ finalUrl: string; contentType: string; body: string }>;
  sheet(url: string): Promise<string>;
  image(url: string): Promise<{ finalUrl: string; contentType: string; bytes: Uint8Array }>;
}
export const SITE_FETCH = Symbol('SITE_FETCH');

export const defaultSiteFetch: SiteFetch = {
  allowed: (url) => isAllowedByRobots(url),
  page: (url) => safeFetchText(url),
  sheet: async (url) =>
    (await safeFetchText(url, { allowedTypes: ['text/css'], maxBytes: 500 * 1024 })).body,
  image: (url) => safeFetchImage(url, { maxBytes: MAX_UPLOAD_BYTES }),
};

export const siteUrlSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2000)
    .url()
    .refine((v) => /^https?:\/\//i.test(v), 'Use a web address starting with http:// or https://'),
});

const unsafe = () =>
  new BadRequestException('This URL is not allowed. Use a public http(s) web page.');

@Injectable()
export class SiteBrandService {
  constructor(
    @Inject(SITE_FETCH) private readonly net: SiteFetch,
    private readonly media: MediaService,
  ) {}

  /** Reads a public website and suggests brand settings. Nothing is saved. */
  async suggest(url: string): Promise<SiteBrand & { websiteUrl: string }> {
    try {
      if (!(await this.net.allowed(url)))
        throw new UnprocessableEntityException(
          'This website does not allow automated reading. Fill the brand in by hand instead.',
        );
      const page = await this.net.page(url);
      if (!/html/i.test(page.contentType))
        throw new UnprocessableEntityException('That address is not a web page.');
      const sheets: string[] = [];
      for (const sheetUrl of stylesheetUrls(page.body, page.finalUrl)) {
        try {
          sheets.push(await this.net.sheet(sheetUrl));
        } catch {
          // A style sheet we cannot read only means fewer colours to look at.
        }
      }
      return { ...readSiteBrand(page.body, page.finalUrl, sheets), websiteUrl: page.finalUrl };
    } catch (e) {
      throw this.map(e);
    }
  }

  /** Downloads the website's logo into this organization's media library. */
  async importLogo(orgId: string, userId: string, url: string) {
    let img;
    try {
      img = await this.net.image(url);
    } catch (e) {
      throw this.map(e);
    }
    const buffer = Buffer.from(img.bytes);
    const type = detectImageType(buffer);
    if (!type)
      throw new UnprocessableEntityException(
        'That address is not a PNG, JPEG, WebP or GIF picture.',
      );
    return this.media.addProcessed(orgId, userId, {
      buffer,
      filename: `logo.${type.ext}`,
      mimeType: type.mime,
    });
  }

  private map(e: unknown) {
    if (e instanceof UnsafeUrlError) return unsafe();
    if (e instanceof FetchFailedError) return new UnprocessableEntityException(e.message);
    return e;
  }
}
