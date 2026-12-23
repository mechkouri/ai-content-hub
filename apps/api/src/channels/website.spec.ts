import { createHmac } from 'crypto';
import { UnprocessableEntityException } from '@nestjs/common';
import { ChannelAuthError, PermanentPublishError } from './publisher';
import { HttpClient } from './safe-request';
import { WebsitePublisher, signBody } from './website.publisher';

const endpoint = 'https://media-elegant.example/api/hub/articles';
const key = 'k'.repeat(40);

const make = (impl: HttpClient) => {
  const http = jest.fn(impl);
  return { http, site: new WebsitePublisher(http) };
};
const payload = {
  kind: 'ARTICLE' as const,
  title: 'Open Day',
  text: 'Body text',
  html: '<p>Body</p><figure><img src="media:11111111-1111-4111-8111-111111111111"></figure>',
  slug: 'open-day',
  excerpt: 'Short',
  language: 'fr',
};
const channel = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  name: 'Site',
  config: { endpointUrl: endpoint, publishAs: 'publish' },
  secret: { signingKey: key },
  ...over,
});
const body = (call: unknown[]) => JSON.parse((call[1] as any).raw.data.toString('utf8'));

describe('custom website channel', () => {
  it('only publishes articles', () => {
    const { site } = make(async () => ({ status: 200, json: { ok: true } }));
    expect(site.supports('ARTICLE')).toBe(true);
    expect(site.supports('FACEBOOK')).toBe(false);
  });

  it('signs the exact body together with the time', () => {
    const sig = signBody(key, '1700000000', '{"a":1}');
    expect(sig).toBe(
      'sha256=' + createHmac('sha256', key).update('1700000000.{"a":1}').digest('hex'),
    );
  });

  describe('connecting', () => {
    it('sends a signed test message and keeps only the address and mode', async () => {
      const { site, http } = make(async () => ({ status: 200, json: { ok: true } }));
      const r = await site.prepare({
        endpointUrl: endpoint + '/?x=1#y',
        signingKey: key,
        publishAs: 'draft',
      });
      expect(r.config).toEqual({ endpointUrl: endpoint, publishAs: 'draft' });
      expect(r.secret).toEqual({ signingKey: key });
      const call = http.mock.calls[0];
      expect(call[0]).toBe(endpoint);
      expect(call[1]?.method).toBe('POST');
      const sent = body(call);
      expect(sent.event).toBe('ping');
      const h = call[1]?.headers as Record<string, string>;
      expect(h['X-Hub-Signature']).toBe(
        signBody(key, h['X-Hub-Timestamp'], (call[1] as any).raw.data.toString('utf8')),
      );
    });

    const fails = async (impl: HttpClient, re: RegExp, input: Record<string, unknown> = {}) => {
      const { site } = make(impl);
      const full = { endpointUrl: endpoint, signingKey: key, ...input };
      await expect(site.prepare(full)).rejects.toThrow(UnprocessableEntityException);
      await expect(site.prepare(full)).rejects.toThrow(re);
    };

    it('explains each way connecting can fail', async () => {
      await fails(async () => ({ status: 401, json: null }), /did not accept the secret key/);
      await fails(async () => ({ status: 404, json: null }), /address was not found/);
      await fails(async () => ({ status: 200, json: { hello: 1 } }), /did not answer the test/);
      await fails(async () => ({ status: 500, json: null }), /error \(500\)/);
      await fails(async () => {
        throw new Error('x');
      }, /Could not connect/);
    });

    it('demands https and a long enough key', async () => {
      const { site, http } = make(async () => ({ status: 200, json: { ok: true } }));
      await expect(
        site.prepare({ endpointUrl: 'http://media-elegant.example/x', signingKey: key }),
      ).rejects.toThrow(/https/);
      await expect(site.prepare({ endpointUrl: endpoint, signingKey: 'short' })).rejects.toThrow();
      expect(http).not.toHaveBeenCalled();
    });

    it('keeps the address when reconnecting with a new key', () => {
      const { site } = make(async () => ({ status: 200, json: null }));
      expect(
        site.reconnectInput({ endpointUrl: endpoint, publishAs: 'draft' }, { signingKey: 'n' }),
      ).toEqual({ endpointUrl: endpoint, publishAs: 'draft', signingKey: 'n' });
      expect(site.identity({ endpointUrl: endpoint })).toBe(endpoint);
    });
  });

  describe('publishing', () => {
    it('sends the article, signed, with pictures, and returns the id and link', async () => {
      const { site, http } = make(async () => ({
        status: 201,
        json: { id: 42, url: 'https://media-elegant.example/blog/open-day' },
      }));
      const media = [
        { filename: 'cover.jpg', mimeType: 'image/jpeg', data: Buffer.from('COVER'), altText: 'A' },
      ];
      const inline = [
        {
          filename: 'a.png',
          mimeType: 'image/png',
          data: Buffer.from('INLINE'),
          assetId: '11111111-1111-4111-8111-111111111111',
          width: 800,
          height: 600,
          altText: 'In text',
        },
      ];
      const r = await site.publish(channel(), payload, media, inline);
      expect(r).toEqual({ externalId: '42', url: 'https://media-elegant.example/blog/open-day' });
      const call = http.mock.calls[0];
      const sent = body(call);
      expect(sent).toMatchObject({
        event: 'article.publish',
        status: 'publish',
        title: 'Open Day',
        slug: 'open-day',
        excerpt: 'Short',
        language: 'fr',
        html: payload.html,
      });
      expect(sent.images).toEqual([
        {
          id: 'featured',
          role: 'featured',
          filename: 'cover.jpg',
          mimeType: 'image/jpeg',
          alt: 'A',
          dataBase64: Buffer.from('COVER').toString('base64'),
        },
        {
          id: '11111111-1111-4111-8111-111111111111',
          role: 'inline',
          filename: 'a.png',
          mimeType: 'image/png',
          alt: 'In text',
          width: 800,
          height: 600,
          dataBase64: Buffer.from('INLINE').toString('base64'),
        },
      ]);
      const h = call[1]?.headers as Record<string, string>;
      expect(h['X-Hub-Signature']).toBe(
        signBody(key, h['X-Hub-Timestamp'], (call[1] as any).raw.data.toString('utf8')),
      );
      expect(h['X-Hub-Idempotency-Key']).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(call)).not.toContain(key); // the key itself never travels
    });

    it('does not send the cover picture a second time inside the article', async () => {
      const { site, http } = make(async () => ({ status: 200, json: { id: 'a1' } }));
      const same = Buffer.from('SAME-PICTURE');
      const dup = '11111111-1111-4111-8111-111111111111';
      const other = '22222222-2222-4222-8222-222222222222';
      const html =
        `<p>Intro</p><figure><img src="media:${dup}" alt="x"><figcaption>c</figcaption></figure>` +
        `<p>More</p><figure><img src="media:${other}" alt="y"></figure>`;
      await site.publish(
        channel(),
        { ...payload, html },
        [{ filename: 'cover.webp', mimeType: 'image/webp', data: same, altText: 'A' }],
        [
          { filename: 'a.webp', mimeType: 'image/webp', data: same, assetId: dup, altText: 'x' },
          {
            filename: 'b.webp',
            mimeType: 'image/webp',
            data: Buffer.from('OTHER'),
            assetId: other,
          },
        ],
      );
      const sent = body(http.mock.calls[0]);
      expect(sent.images.map((i: { id: string }) => i.id)).toEqual(['featured', other]);
      expect(sent.html).not.toContain(dup);
      expect(sent.html).toContain(`media:${other}`);
      expect(sent.html).toContain('<p>Intro</p>');
    });

    it('asks for a draft when the channel is set to drafts', async () => {
      const { site, http } = make(async () => ({ status: 200, json: { id: 'a1' } }));
      const r = await site.publish(
        channel({ config: { endpointUrl: endpoint, publishAs: 'draft' } }),
        payload,
        [],
        [],
      );
      expect(body(http.mock.calls[0]).status).toBe('draft');
      expect(r.externalId).toBe('a1'); // the id the site gave
    });

    it('uses the slug when the site gives no id', async () => {
      const { site } = make(async () => ({ status: 200, json: { ok: true } }));
      expect((await site.publish(channel(), payload, [], [])).externalId).toBe('open-day');
    });

    it('sends the same idempotency key for the same article, so a retry cannot duplicate it', async () => {
      const { site, http } = make(async () => ({ status: 200, json: { ok: true } }));
      await site.publish(channel(), payload, [], []);
      await site.publish(channel(), payload, [], []);
      const keys = http.mock.calls.map((c) => (c[1]?.headers as any)['X-Hub-Idempotency-Key']);
      expect(keys[0]).toBe(keys[1]);
    });

    it('sorts failures into reconnect, retry later and never', async () => {
      const run = (status: number) =>
        make(async () => ({ status, json: { message: 'No' } })).site.publish(
          channel(),
          payload,
          [],
          [],
        );
      await expect(run(401)).rejects.toThrow(ChannelAuthError);
      await expect(run(403)).rejects.toThrow(ChannelAuthError);
      await expect(run(422)).rejects.toThrow(PermanentPublishError);
      await expect(run(500)).rejects.not.toThrow(PermanentPublishError);
      await expect(run(429)).rejects.not.toThrow(PermanentPublishError);
    });

    it('refuses without a saved key or an article body', async () => {
      const { site } = make(async () => ({ status: 200, json: {} }));
      await expect(site.publish(channel({ secret: null }), payload, [], [])).rejects.toThrow(
        ChannelAuthError,
      );
      await expect(
        site.publish(channel(), { ...payload, html: undefined }, [], []),
      ).rejects.toThrow(PermanentPublishError);
    });
  });

  describe('updating', () => {
    it('sends the article again, marked as an update, and returns the link', async () => {
      const { site, http } = make(async () => ({
        status: 200,
        json: { id: 42, url: 'https://media-elegant.example/fr/blog/open-day' },
      }));
      const r = await site.update(channel(), payload, [], [], '42');
      expect(r).toEqual({
        externalId: '42',
        url: 'https://media-elegant.example/fr/blog/open-day',
      });
      const call = http.mock.calls[0];
      expect(body(call)).toMatchObject({
        event: 'article.publish',
        update: true,
        slug: 'open-day',
        title: 'Open Day',
        html: payload.html,
      });
      const h = call[1]?.headers as Record<string, string>;
      expect(h['X-Hub-Signature']).toBe(
        signBody(key, h['X-Hub-Timestamp'], (call[1] as any).raw.data.toString('utf8')),
      );
    });

    it('uses a different idempotency key when the text changed, and the same one for a retry', async () => {
      const keys: string[] = [];
      const { site } = make(async (_u, o) => {
        keys.push((o?.headers as Record<string, string>)['X-Hub-Idempotency-Key']);
        return { status: 200, json: { id: 1 } };
      });
      await site.update(channel(), payload, [], [], '1');
      await site.update(channel(), payload, [], [], '1');
      await site.update(channel(), { ...payload, html: '<p>Changed</p>' }, [], [], '1');
      expect(keys[0]).toBe(keys[1]);
      expect(keys[2]).not.toBe(keys[0]);
    });

    it('sorts failures like publishing does', async () => {
      const run = (status: number) =>
        make(async () => ({ status, json: { message: 'No' } })).site.update(
          channel(),
          payload,
          [],
          [],
          null,
        );
      await expect(run(401)).rejects.toThrow(ChannelAuthError);
      await expect(run(422)).rejects.toThrow(PermanentPublishError);
      await expect(run(500)).rejects.not.toThrow(PermanentPublishError);
    });
  });

  describe('withdrawing', () => {
    it('sends a signed request to take the article off the site', async () => {
      const { site, http } = make(async () => ({ status: 200, json: { ok: true } }));
      await site.unpublish(channel(), { slug: 'open-day', language: 'fr' });
      const call = http.mock.calls[0];
      expect(call[0]).toBe(endpoint);
      expect(body(call)).toEqual({ event: 'article.unpublish', slug: 'open-day', language: 'fr' });
      const h = call[1]?.headers as Record<string, string>;
      expect(h['X-Hub-Signature']).toBe(
        signBody(key, h['X-Hub-Timestamp'], (call[1] as any).raw.data.toString('utf8')),
      );
      expect(JSON.stringify(call)).not.toContain(key);
    });

    it('explains when the site is too old to remove articles, or the key was changed', async () => {
      const run = (status: number) =>
        make(async () => ({ status, json: { error: 'x' } })).site.unpublish(channel(), {
          slug: 'open-day',
          language: 'fr',
        });
      await expect(run(400)).rejects.toThrow(/does not support removing/);
      await expect(run(401)).rejects.toThrow(ChannelAuthError);
      await expect(run(500)).rejects.not.toThrow(PermanentPublishError);
    });

    it('refuses without an address to remove', async () => {
      const { site } = make(async () => ({ status: 200, json: {} }));
      await expect(site.unpublish(channel(), { slug: '', language: 'fr' })).rejects.toThrow(
        PermanentPublishError,
      );
    });

    it('refuses without a saved key', async () => {
      const { site } = make(async () => ({ status: 200, json: {} }));
      await expect(
        site.unpublish(channel({ secret: null }), { slug: 'a', language: 'fr' }),
      ).rejects.toThrow(ChannelAuthError);
    });
  });
});
