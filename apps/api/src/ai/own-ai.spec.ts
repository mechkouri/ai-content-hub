import { AiKind } from '@prisma/client';
import { AiProvidersService } from './ai-providers.service';
import { AiService } from './ai.service';
import { TextProvider } from './ai.types';
import { CustomAiClient } from './custom-client';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ctx = { orgId: ORG, userId: 'u' };
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
  Buffer.alloc(20),
]);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const said = (content: string, finish_reason = 'stop') =>
  json(200, {
    model: 'm1',
    choices: [{ message: { content }, finish_reason }],
    usage: { prompt_tokens: 3, completion_tokens: 4 },
  });

function client(...replies: Response[]) {
  const sent: { url: string; headers: Record<string, string>; body: any }[] = [];
  const c = new CustomAiClient();
  c.resolver = async () => ['93.184.216.34'];
  c.transport = async (req) => {
    sent.push({
      url: req.url.toString(),
      headers: req.headers,
      body: JSON.parse(String(req.body)),
    });
    return replies.shift()!;
  };
  return { c, sent };
}
const openai = {
  protocol: 'openai' as const,
  baseUrl: 'https://api.example.com/v1/',
  apiKey: 'k1',
};
const anthropic = {
  protocol: 'anthropic' as const,
  baseUrl: 'https://claude.example.com',
  apiKey: 'k2',
};
const ask = { model: 'm1', system: 'be brief', prompt: 'hi', maxTokens: 100, json: true };
const codeOf = (e: any) => e.getResponse?.() ?? e;

describe('talking to your own AI platform', () => {
  it('speaks the OpenAI shape', async () => {
    const { c, sent } = client(said('{"a":1}'));
    const out = await c.text(openai, ask);
    expect(out).toEqual({ text: '{"a":1}', model: 'm1', promptTokens: 3, completionTokens: 4 });
    expect(sent[0].url).toBe('https://api.example.com/v1/chat/completions');
    expect(sent[0].headers.Authorization).toBe('Bearer k1');
    expect(sent[0].body).toMatchObject({
      model: 'm1',
      max_tokens: 100,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'be brief' },
        { role: 'user', content: 'hi' },
      ],
    });
  });

  it('speaks the Anthropic shape', async () => {
    const { c, sent } = client(
      json(200, {
        model: 'c1',
        content: [{ type: 'text', text: 'Hello' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 2 },
      }),
    );
    const out = await c.text(anthropic, { ...ask, model: 'c1' });
    expect(out.text).toBe('Hello');
    expect(sent[0].url).toBe('https://claude.example.com/v1/messages');
    expect(sent[0].headers['x-api-key']).toBe('k2');
    expect(sent[0].headers['anthropic-version']).toBeDefined();
    expect(sent[0].body).toMatchObject({ system: 'be brief', max_tokens: 100 });
  });

  it('drops or renames a setting the model refuses', async () => {
    const no = (message: string) => json(400, { error: { message } });
    const { c, sent } = client(
      no("Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens'."),
      no("'temperature' does not support 0.6"),
      said('ok'),
    );
    await c.text(openai, { ...ask, temperature: 0.6 });
    expect(sent[2].body.max_completion_tokens).toBe(100);
    expect(sent[2].body.max_tokens).toBeUndefined();
    expect(sent[2].body.temperature).toBeUndefined();
  });

  it('never calls a private address or plain http', async () => {
    for (const baseUrl of ['http://api.example.com', 'https://127.0.0.1/v1', 'https://localhost']) {
      const { c, sent } = client();
      await expect(c.text({ ...openai, baseUrl }, ask)).rejects.toBeDefined();
      expect(sent).toHaveLength(0);
    }
  });

  it('explains refusals without repeating what the platform said', async () => {
    const { c } = client(json(401, { error: { message: 'bad key sk-secret' } }));
    const err = await c.text(openai, ask).catch((e) => e);
    expect(codeOf(err).code).toBe('OWN_AI_ERROR');
    expect(codeOf(err).message).toMatch(/refused the key/);
    expect(JSON.stringify(codeOf(err))).not.toContain('sk-secret');
  });

  it('reads a picture sent back as data', async () => {
    const { c, sent } = client(json(200, { data: [{ b64_json: PNG.toString('base64') }] }));
    const out = await c.image(openai, { model: 'img1', prompt: 'a cat' });
    expect(out.mimeType).toBe('image/png');
    expect(sent[0].url).toBe('https://api.example.com/v1/images/generations');
  });
});

describe('the models a platform offers', () => {
  const listing = (reply: Response) => {
    const seen: { url: string; method?: string; headers: Record<string, string> }[] = [];
    const c = new CustomAiClient();
    c.resolver = async () => ['93.184.216.34'];
    c.transport = async (req) => {
      seen.push({ url: req.url.toString(), method: req.method, headers: req.headers });
      return reply;
    };
    return { c, seen };
  };

  it('lists them by name, sorted, without the "models/" prefix Gemini adds', async () => {
    const { c, seen } = listing(
      json(200, { data: [{ id: 'models/b' }, { id: 'a' }, { id: 'a' }, { id: 5 }, null] }),
    );
    expect(await c.models(openai)).toEqual(['a', 'b']);
    expect(seen[0]).toMatchObject({ url: 'https://api.example.com/v1/models', method: 'GET' });
    expect(seen[0].headers.Authorization).toBe('Bearer k1');
  });

  it('asks Anthropic its own way', async () => {
    const { c, seen } = listing(json(200, { data: [{ id: 'c1' }] }));
    expect(await c.models(anthropic)).toEqual(['c1']);
    expect(seen[0].url).toBe('https://claude.example.com/v1/models?limit=1000');
    expect(seen[0].headers['x-api-key']).toBe('k2');
  });

  it('says why when the key is refused', async () => {
    const { c } = listing(json(401, {}));
    const err = await c.models(openai).catch((e) => e);
    expect(codeOf(err).message).toMatch(/refused the key/);
  });
});

function database() {
  const providers: any[] = [];
  const settings: Record<string, any> = {};
  let n = 0;
  return {
    providers,
    settings,
    aiProvider: {
      findMany: async ({ where }: any) =>
        providers.filter((p) => p.organizationId === where.organizationId),
      findFirst: async ({ where }: any) =>
        providers.find((p) => p.id === where.id && p.organizationId === where.organizationId) ??
        null,
      count: async ({ where }: any) =>
        providers.filter((p) => p.organizationId === where.organizationId).length,
      create: async ({ data }: any) => {
        const row = { id: `p${++n}`, createdAt: new Date(), ...data };
        providers.push(row);
        return row;
      },
      delete: async ({ where }: any) => {
        providers.splice(
          providers.findIndex((p) => p.id === where.id),
          1,
        );
      },
    },
    aiSetting: {
      findUnique: async ({ where }: any) => settings[where.organizationId] ?? null,
      upsert: async ({ where, update, create }: any) => {
        const old = settings[where.organizationId];
        return (settings[where.organizationId] = old ? { ...old, ...update } : create);
      },
    },
  };
}
const secrets = {
  configured: true,
  encrypt: (v: Record<string, string>) => `sealed:${Buffer.from(v.apiKey).toString('base64')}`,
  decrypt: (s: string) => ({ apiKey: Buffer.from(s.slice(7), 'base64').toString() }),
};
const add = { name: 'Mine', protocol: 'openai' as const, baseUrl: openai.baseUrl, apiKey: 'sk-1' };

function setup(...replies: Response[]) {
  const db = database();
  const { c, sent } = client(...replies);
  const service = new AiProvidersService(db as any, secrets as any, c);
  return { db, service, c, sent };
}

describe('your AI platforms and the step each one does', () => {
  it('stores the key sealed and never gives it back', async () => {
    const { db, service } = setup();
    const made = await service.create(ORG, add);
    expect(db.providers[0].secret).not.toContain('sk-1');
    expect(JSON.stringify([made, await service.list(ORG)])).not.toMatch(/sk-1|sealed/);
    expect(await service.list(OTHER)).toEqual([]);
  });

  it('gives each step its own platform and model', async () => {
    const { service } = setup();
    const { id } = await service.create(ORG, add);
    await service.setSteps(ORG, { write: { providerId: id, model: 'big' }, read: null });
    expect(await service.choice(ORG, 'write')).toMatchObject({
      model: 'big',
      connection: { apiKey: 'sk-1' },
    });
    expect(await service.choice(ORG, 'read')).toBeNull();
  });

  it('refuses another organization’s platform, and pictures from Anthropic', async () => {
    const { service } = setup();
    const theirs = await service.create(OTHER, add);
    await expect(
      service.setSteps(ORG, { write: { providerId: theirs.id, model: 'x' } }),
    ).rejects.toMatchObject({ status: 404 });
    const claude = await service.create(ORG, { ...add, protocol: 'anthropic' });
    await expect(
      service.setSteps(ORG, { image: { providerId: claude.id, model: 'x' } }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('forgets the steps of a removed platform', async () => {
    const { service } = setup();
    const { id } = await service.create(ORG, add);
    await service.setSteps(ORG, { write: { providerId: id, model: 'big' } });
    await service.remove(ORG, id);
    expect(await service.steps(ORG)).toEqual({});
  });

  const free = (): TextProvider => ({
    id: 'openrouter',
    isConfigured: () => true,
    assertFree: jest.fn(),
    listFreeModels: async () => [],
    generate: jest.fn(async () => ({
      text: 'free answer',
      model: 'f',
      promptTokens: 0,
      completionTokens: 0,
    })),
  });
  const limits = () => ({
    getSettings: async () => null,
    assertAllowed: jest.fn(),
    record: jest.fn(),
  });

  it('uses your model for its step and the free one elsewhere', async () => {
    const { service, c, sent } = setup(said('paid answer'));
    const { id } = await service.create(ORG, add);
    await service.setSteps(ORG, { write: { providerId: id, model: 'big' } });
    const p = free();
    const l = limits();
    const ai = new AiService([p], [], l as any, service, c);

    const mine = await ai.generateText(ctx, { prompt: 'x', step: 'write' });
    expect(mine).toMatchObject({ text: 'paid answer', provider: 'Mine' });
    expect(sent[0].body.model).toBe('big');
    expect(p.generate).not.toHaveBeenCalled();
    expect(l.assertAllowed).toHaveBeenCalledWith(ORG, AiKind.TEXT);

    expect((await ai.generateText(ctx, { prompt: 'x', step: 'read' })).text).toBe('free answer');
  });

  it('does not quietly switch to a free model when yours fails', async () => {
    const { service, c } = setup(json(401, {}));
    const { id } = await service.create(ORG, add);
    await service.setSteps(ORG, { write: { providerId: id, model: 'big' } });
    const p = free();
    const l = limits();
    const ai = new AiService([p], [], l as any, service, c);
    await expect(ai.generateText(ctx, { prompt: 'x', step: 'write' })).rejects.toBeDefined();
    expect(p.generate).not.toHaveBeenCalled();
    expect(l.record).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED' }));
  });
});
