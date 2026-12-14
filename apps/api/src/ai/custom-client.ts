import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  assertSafeUrl,
  defaultResolver,
  defaultTransport,
  FetchFailedError,
  Resolver,
  safeFetchImage,
  Transport,
} from '../sources/safe-fetch';
import { ImageResult, TextRequest, TextResult } from './ai.types';

/** Most platforms copy OpenAI's API (including Google Gemini's compatible address); Anthropic has its own. */
export type Protocol = 'openai' | 'anthropic';

export interface Connection {
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
}

const TIMEOUT_MS = 120_000;
const MAX_REPLY_BYTES = 20 * 1024 * 1024;

/** The platform's own words are never passed on: they can echo the key or internal details. */
const fail = (message: string, status = HttpStatus.BAD_GATEWAY) =>
  new HttpException({ code: 'OWN_AI_ERROR', message }, status);

function failure(status: number) {
  if (status === 401 || status === 403)
    return fail('Your AI platform refused the key. Check it and add the platform again.');
  if (status === 402) return fail('Your AI platform has no credit left.');
  if (status === 429)
    return fail('Your AI platform is limiting requests or your quota is used up. Try again later.');
  if (status === 404)
    return fail('Your AI platform does not know this model, or the address is wrong.');
  if (status === 400 || status === 422)
    return fail('Your AI platform rejected the request. Check the model name.');
  return fail('Your AI platform is not answering properly. Try again later.');
}

function sniff(data: Buffer): string | null {
  if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg';
  if (data.subarray(1, 4).toString() === 'PNG') return 'image/png';
  if (data.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

@Injectable()
export class CustomAiClient {
  /** Tests replace these two. */
  resolver: Resolver = defaultResolver;
  transport: Transport = defaultTransport;

  /** Only public https addresses: the server must never be pointed at its own network. */
  async checkAddress(address: string) {
    const refuse = () =>
      fail(
        'That address cannot be used. Enter the public https address of the platform.',
        HttpStatus.BAD_REQUEST,
      );
    if (!/^https:\/\//i.test(address)) throw refuse();
    try {
      return await assertSafeUrl(address, this.resolver);
    } catch {
      throw refuse();
    }
  }

  private post(url: string, headers: Record<string, string>, body: object) {
    return this.send('POST', url, headers, body);
  }

  private async send(
    method: 'GET' | 'POST',
    url: string,
    headers: Record<string, string>,
    body?: object,
  ) {
    const target = await this.checkAddress(url);
    let res: Response;
    let raw: string;
    try {
      res = await this.transport({
        ...target,
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body && JSON.stringify(body),
        timeoutMs: TIMEOUT_MS,
      });
      raw = await res.text();
    } catch (e) {
      throw fail(
        e instanceof FetchFailedError && /too long/.test(e.message)
          ? 'Your AI platform took too long to respond.'
          : 'Your AI platform could not be reached.',
      );
    }
    if (raw.length > MAX_REPLY_BYTES) throw failure(502);
    let data: any = null;
    try {
      data = JSON.parse(raw);
    } catch {
      /* an error page */
    }
    return { status: res.status, ok: res.ok, data, raw };
  }

  /** The model names the platform says this key can use. */
  async models(conn: Connection): Promise<string[]> {
    const base = conn.baseUrl.replace(/\/+$/, '');
    const r =
      conn.protocol === 'anthropic'
        ? await this.send('GET', `${base.replace(/\/v1$/, '')}/v1/models?limit=1000`, {
            'x-api-key': conn.apiKey,
            'anthropic-version': '2023-06-01',
          })
        : await this.send('GET', `${base}/models`, { Authorization: `Bearer ${conn.apiKey}` });
    if (!r.ok) throw failure(r.status);
    const ids: string[] = (Array.isArray(r.data?.data) ? r.data.data : [])
      .map((m: any) => m?.id)
      .filter((id: unknown) => typeof id === 'string' && id.length <= 200)
      .map((id: string) => id.replace(/^models\//, ''));
    return [...new Set(ids)].sort().slice(0, 1000);
  }

  async text(conn: Connection, req: TextRequest): Promise<TextResult> {
    const base = conn.baseUrl.replace(/\/+$/, '');
    return conn.protocol === 'anthropic'
      ? this.anthropic(base, conn.apiKey, req)
      : this.openai(base, conn.apiKey, req);
  }

  private async openai(base: string, apiKey: string, req: TextRequest): Promise<TextResult> {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: [
        ...(req.system ? [{ role: 'system', content: req.system }] : []),
        { role: 'user', content: req.prompt },
      ],
      ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    };
    // Newer models refuse some settings and say which: adjust and ask again.
    for (let round = 0; ; round++) {
      const r = await this.post(
        `${base}/chat/completions`,
        { Authorization: `Bearer ${apiKey}` },
        body,
      );
      if (r.status === 400 && round < 3) {
        if (body.max_tokens && /max_completion_tokens/.test(r.raw)) {
          body.max_completion_tokens = body.max_tokens;
          delete body.max_tokens;
          continue;
        }
        const refused = ['temperature', 'response_format'].find(
          (k) => k in body && r.raw.includes(k),
        );
        if (refused) {
          delete body[refused];
          continue;
        }
      }
      if (!r.ok) throw failure(r.status);
      const choice = r.data?.choices?.[0];
      return this.result(
        choice?.message?.content,
        req,
        choice?.finish_reason === 'length',
        r.data?.model,
        r.data?.usage?.prompt_tokens,
        r.data?.usage?.completion_tokens,
      );
    }
  }

  private async anthropic(base: string, apiKey: string, req: TextRequest): Promise<TextResult> {
    const r = await this.post(
      `${base.replace(/\/v1$/, '')}/v1/messages`,
      { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      {
        model: req.model,
        max_tokens: req.maxTokens ?? 4096,
        ...(req.system ? { system: req.system } : {}),
        messages: [{ role: 'user', content: req.prompt }],
      },
    );
    if (!r.ok) throw failure(r.status);
    const text = (r.data?.content ?? [])
      .filter((b: any) => b?.type === 'text')
      .map((b: any) => b.text)
      .join('');
    return this.result(
      text,
      req,
      r.data?.stop_reason === 'max_tokens',
      r.data?.model,
      r.data?.usage?.input_tokens,
      r.data?.usage?.output_tokens,
    );
  }

  private result(
    text: unknown,
    req: TextRequest,
    cutOff: boolean,
    model?: string,
    promptTokens?: number,
    completionTokens?: number,
  ): TextResult {
    if (typeof text !== 'string' || !text.trim())
      throw fail('Your AI platform returned an empty answer. Try another model.');
    if (req.json && cutOff)
      throw fail('The answer of your AI model was cut off. Try another model.');
    return {
      text,
      model: model ?? req.model,
      promptTokens: promptTokens ?? 0,
      completionTokens: completionTokens ?? 0,
    };
  }

  async image(conn: Connection, req: { model: string; prompt: string }): Promise<ImageResult> {
    const r = await this.post(
      `${conn.baseUrl.replace(/\/+$/, '')}/images/generations`,
      { Authorization: `Bearer ${conn.apiKey}` },
      { model: req.model, prompt: req.prompt, n: 1 },
    );
    if (!r.ok) throw failure(r.status);
    const item = r.data?.data?.[0];
    const noPicture = () => fail('Your AI platform did not return a picture. Try another model.');
    let data: Buffer;
    if (item?.b64_json) data = Buffer.from(item.b64_json, 'base64');
    else if (item?.url) {
      try {
        const got = await safeFetchImage(item.url, {
          resolver: this.resolver,
          transport: this.transport,
          timeoutMs: TIMEOUT_MS,
        });
        data = Buffer.from(got.bytes);
      } catch {
        throw noPicture();
      }
    } else throw noPicture();
    const mimeType = sniff(data);
    if (!mimeType) throw noPicture();
    return { data, mimeType, model: req.model };
  }
}
