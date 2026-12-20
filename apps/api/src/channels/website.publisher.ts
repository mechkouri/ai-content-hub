import { createHash, createHmac } from 'crypto';
import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { ChannelProvider, ContentKind } from '@prisma/client';
import { z } from 'zod';
import { parseBody } from '../common/parse';
import {
  ChannelAuthError,
  PermanentPublishError,
  PreparedChannel,
  Publisher,
  PublishChannel,
  PublishMedia,
  PublishResult,
} from './publisher';
import {
  FetchFailedError,
  HTTP_CLIENT,
  HttpClient,
  HttpResponse,
  UnsafeUrlError,
} from './safe-request';
import { PostPayload } from './publishing-rules';

const inputSchema = z.object({
  endpointUrl: z.string().trim().url().max(300),
  signingKey: z.string().min(24).max(200),
  publishAs: z.enum(['publish', 'draft']).default('publish'),
});

/** The proof that a message really comes from this app: a keyed hash of the time and the exact body. */
export function signBody(key: string, timestamp: string, body: string): string {
  return 'sha256=' + createHmac('sha256', key).update(`${timestamp}.${body}`).digest('hex');
}

function normalizeEndpoint(input: string): string {
  const u = new URL(input);
  if (u.protocol !== 'https:') {
    throw new UnprocessableEntityException(
      'Use the https address of your site. The messages would travel unprotected over http.',
    );
  }
  return (u.origin + u.pathname).replace(/\/+$/, '');
}

const message = (r: HttpResponse) =>
  typeof r.json?.message === 'string' ? String(r.json.message).slice(0, 300) : '';

/**
 * Publishes articles to any website that has one small address for receiving them.
 * Every message is signed with a shared secret key, so the site can tell it comes from this app.
 */
@Injectable()
export class WebsitePublisher implements Publisher {
  readonly provider = ChannelProvider.WEBSITE;

  constructor(@Inject(HTTP_CLIENT) private readonly http: HttpClient) {}

  supports(kind: ContentKind) {
    return kind === ContentKind.ARTICLE;
  }

  reconnectInput(config: Record<string, unknown>, details: Record<string, unknown>) {
    return {
      endpointUrl: config.endpointUrl,
      publishAs: config.publishAs,
      signingKey: details.signingKey,
    };
  }

  identity(config: Record<string, unknown>) {
    return typeof config.endpointUrl === 'string' ? config.endpointUrl : undefined;
  }

  /** Sends a signed test message, so a wrong address or key is caught before anything is saved. */
  async prepare(input: Record<string, unknown>): Promise<PreparedChannel> {
    const v = parseBody(inputSchema, input);
    const endpointUrl = normalizeEndpoint(v.endpointUrl);
    let res: HttpResponse;
    try {
      res = await this.send(endpointUrl, v.signingKey, { event: 'ping' });
    } catch (e) {
      if (e instanceof UnsafeUrlError) {
        throw new UnprocessableEntityException('That address cannot be used for a website.');
      }
      const why = e instanceof FetchFailedError ? e.message : 'The site could not be reached.';
      throw new UnprocessableEntityException(`Could not connect to the site. ${why}`);
    }
    if (res.status === 401 || res.status === 403) {
      throw new UnprocessableEntityException(
        'Your site did not accept the secret key. Use the same key on the site and here.',
      );
    }
    if (res.status === 404) {
      throw new UnprocessableEntityException(
        'The receiving address was not found on your site. Check the address.',
      );
    }
    if (res.status < 200 || res.status >= 300) {
      throw new UnprocessableEntityException(`Your site answered with an error (${res.status}).`);
    }
    if (res.json?.ok !== true) {
      throw new UnprocessableEntityException(
        'Your site did not answer the test the right way. It must answer {"ok": true}.',
      );
    }
    return {
      config: { endpointUrl, publishAs: v.publishAs },
      secret: { signingKey: v.signingKey },
    };
  }

  async publish(
    channel: PublishChannel,
    payload: PostPayload,
    media: PublishMedia[] = [],
    inline: PublishMedia[] = [],
  ): Promise<PublishResult> {
    const cfg = channel.config as { endpointUrl?: string; publishAs?: string } | null;
    const key = channel.secret?.signingKey;
    if (!cfg?.endpointUrl || !key) {
      throw new ChannelAuthError('This channel has no saved key. Reconnect it.');
    }
    if (!payload.html || !payload.slug) {
      throw new PermanentPublishError('The article has no body or slug to publish.');
    }
    const picture = (m: PublishMedia, id: string, role: 'featured' | 'inline') => ({
      id,
      role,
      filename: m.filename,
      mimeType: m.mimeType,
      alt: m.altText ?? '',
      ...(m.width && m.height ? { width: m.width, height: m.height } : {}),
      dataBase64: m.data.toString('base64'),
    });
    const images = [
      ...(media[0] ? [picture(media[0], 'featured', 'featured')] : []),
      ...inline.filter((m) => m.assetId).map((m) => picture(m, m.assetId!.toLowerCase(), 'inline')),
    ];
    const idempotency = createHash('sha256')
      .update(`${payload.slug}\n${payload.title}`)
      .digest('hex');
    const res = await this.call(
      cfg.endpointUrl,
      key,
      {
        event: 'article.publish',
        status: cfg.publishAs === 'draft' ? 'draft' : 'publish',
        title: payload.title,
        slug: payload.slug,
        excerpt: payload.excerpt ?? '',
        language: payload.language ?? 'en',
        html: payload.html,
        text: payload.text,
        images,
      },
      idempotency,
    );
    const id = res.json?.id;
    return {
      externalId: typeof id === 'string' || typeof id === 'number' ? String(id) : payload.slug,
      url: typeof res.json?.url === 'string' ? res.json.url : null,
    };
  }

  private send(url: string, key: string, data: unknown, idempotency?: string) {
    const raw = JSON.stringify(data);
    const timestamp = String(Math.floor(Date.now() / 1000));
    return this.http(url, {
      method: 'POST',
      headers: {
        'X-Hub-Timestamp': timestamp,
        'X-Hub-Signature': signBody(key, timestamp, raw),
        ...(idempotency ? { 'X-Hub-Idempotency-Key': idempotency } : {}),
      },
      raw: { contentType: 'application/json', data: Buffer.from(raw, 'utf8') },
    });
  }

  /** One signed request, with failures sorted into "try again later" and "will never work". */
  private async call(url: string, key: string, data: unknown, idempotency: string) {
    let res: HttpResponse;
    try {
      res = await this.send(url, key, data, idempotency);
    } catch (e) {
      if (e instanceof UnsafeUrlError)
        throw new PermanentPublishError('The site address is not allowed.');
      throw new Error(e instanceof FetchFailedError ? e.message : 'Could not reach the site.');
    }
    if (res.status >= 200 && res.status < 300) return res;
    if (res.status === 401 || res.status === 403) {
      throw new ChannelAuthError(
        'Your site rejected the secret key (it may have been changed). Reconnect the channel.',
      );
    }
    if (res.status === 429 || res.status >= 500) {
      throw new Error(`Your site is not available right now (${res.status}).`);
    }
    const detail = message(res);
    throw new PermanentPublishError(
      `Your site refused the article (${res.status})${detail ? `: ${detail}` : '.'}`,
    );
  }
}
