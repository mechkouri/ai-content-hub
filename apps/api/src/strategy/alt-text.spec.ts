import sharp from 'sharp';
import { altTag, cleanAlt, picturesWithoutAlt } from './alt-text';
import { StrategyService } from './strategy.service';

const html = `<html lang="fr"><head><title>Traçabilité</title></head><body>
<p>La traçabilité des produits dans votre cuisine, avec les dates et les lots de chaque livraison.</p>
<img src="/a.jpg"><img src="/a.jpg"><img src="b.png" alt=""><img alt="ok" src="c.jpg">
<img src="data:image/gif;base64,R0lGOD" data-src="https://cdn.example.com/lazy.webp">
<img src="/logo.svg"><img src="ftp://x/y.jpg"></body></html>`;

describe('pictures without a description', () => {
  it('lists each one once, with its full address, following lazy loading', () => {
    expect(picturesWithoutAlt(html, 'https://example.com/page/')).toEqual([
      'https://example.com/a.jpg',
      'https://cdn.example.com/lazy.webp',
    ]);
  });

  it('tidies what the AI wrote and refuses nothing-answers', () => {
    expect(cleanAlt('"Image de : un chef note la température."')).toBe(
      'un chef note la température',
    );
    expect(cleanAlt('Photo of a kitchen')).toBe('a kitchen');
    expect(cleanAlt('  ')).toBe('');
    expect(cleanAlt('mot '.repeat(60)).length).toBeLessThanOrEqual(125);
  });

  it('writes a line that can be pasted safely', () => {
    expect(altTag('https://x.com/a.jpg?a=1&b=2', 'A "chef"')).toBe(
      '<img src="https://x.com/a.jpg?a=1&amp;b=2" alt="A &quot;chef&quot;">',
    );
  });
});

describe('describing the pictures of a page', () => {
  async function make(pictures: (url: string) => Promise<any>) {
    const ai = {
      generateJson: jest.fn(async (_c: unknown, o: any) => ({
        data: o.schema.parse({ alt: 'Un chef dans sa cuisine' }),
      })),
    };
    const fetch = async () => ({
      finalUrl: 'https://example.com/page/',
      contentType: 'text/html',
      body: html,
    });
    const service = new StrategyService(
      {} as any,
      { fetch } as any,
      ai as any,
      async () => null,
      pictures,
    );
    return { service, ai };
  }
  const png = () =>
    sharp({ create: { width: 40, height: 30, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();

  it('looks at each picture and writes its description in the page language', async () => {
    const bytes = await png();
    const { service, ai } = await make(async (url) => ({ finalUrl: url, bytes }));
    const out = await service.describePictures('o', 'u', 'https://example.com/page/', 'en');
    expect(out.total).toBe(2);
    expect(out.pictures.map((p) => p.alt)).toEqual([
      'Un chef dans sa cuisine',
      'Un chef dans sa cuisine',
    ]);
    expect(out.pictures[0].tag).toContain('alt="Un chef dans sa cuisine"');
    expect(ai.generateJson.mock.calls[0][1].image).toMatch(/^data:image\/jpeg;base64,/);
    expect(ai.generateJson.mock.calls[0][1].system).toContain('French');
  });

  it('skips a picture that cannot be read and keeps the others', async () => {
    const bytes = await png();
    const { service, ai } = await make(async (url) => {
      if (url.endsWith('a.jpg')) return { finalUrl: url, bytes: Buffer.from('not a picture') };
      return { finalUrl: url, bytes };
    });
    const out = await service.describePictures('o', 'u', 'https://example.com/page/', 'en');
    expect(out.pictures.map((p) => p.alt)).toEqual(['', 'Un chef dans sa cuisine']);
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });

  it('says why when the AI could not do any of them', async () => {
    const bytes = await png();
    const { service, ai } = await make(async (url) => ({ finalUrl: url, bytes }));
    ai.generateJson.mockRejectedValue(new Error('Daily limit reached'));
    await expect(
      service.describePictures('o', 'u', 'https://example.com/page/', 'en'),
    ).rejects.toThrow('Daily limit reached');
  });
});
