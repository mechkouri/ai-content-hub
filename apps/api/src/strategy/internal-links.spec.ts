import { linkChance } from './internal-links';
import { StrategyService } from './strategy.service';

const target = 'https://www.example.com/plan-pms/';
const page = (body: string, title = 'Page') =>
  `<html><head><title>${title}</title></head><body><nav><a href="/plan-pms/">PMS</a></nav>${body}</body></html>`;
const mention = '<p>Bienvenue. Votre plan de maîtrise sanitaire doit rester à jour. Merci.</p>';

describe('a page that could link to another', () => {
  const chance = (body: string) =>
    linkChance(page(body), 'https://example.com/a', target, 'plan de maitrise sanitaire');

  it('gives the sentence that speaks of it, ignoring the menu link', () => {
    expect(chance(mention)).toEqual({
      linked: false,
      sentence: 'Votre plan de maîtrise sanitaire doit rester à jour.',
    });
  });

  it('knows when the text already links there, however the address is written', () => {
    expect(chance(`${mention}<p><a href="http://example.com/plan-pms#x">ici</a></p>`).linked).toBe(
      true,
    );
  });

  it('gives no sentence when the page does not speak of it', () => {
    expect(chance('<p>Nos horaires et notre adresse à Casablanca.</p>').sentence).toBeNull();
  });
});

describe('finding where to link from', () => {
  const pages: Record<string, string> = {
    'https://example.com/': page('<p>Accueil.</p>'),
    'https://example.com/a': page(mention, 'Article A'),
    'https://example.com/b': page(`${mention}<p><a href="/plan-pms/">voir</a></p>`),
    'https://example.com/c': page('<p>Autre sujet.</p>'),
  };
  const sitemap = `<urlset>${['a', 'b', 'c', 'plan-pms/']
    .map((p) => `<url><loc>https://example.com/${p}</loc></url>`)
    .join('')}<url><loc>https://other.com/x</loc></url></urlset>`;

  it('lists the pages that speak of it without linking, and counts the ones that do', async () => {
    const fetch = jest.fn(async (url: string) => {
      const full = new URL(url).href;
      const body = pages[full];
      if (!body) throw new Error(`unexpected ${url}`);
      return { finalUrl: full, contentType: 'text/html', body };
    });
    const service = new StrategyService({} as any, { fetch } as any, {} as any, async (from) =>
      from.endsWith('robots.txt') ? null : sitemap,
    );
    const out = await service.internalLinks(
      'https://example.com/plan-pms/',
      'plan de maitrise sanitaire',
    );
    expect(out).toEqual({
      checked: 4,
      linking: 1,
      suggestions: [
        {
          url: 'https://example.com/a',
          title: 'Article A',
          sentence: 'Votre plan de maîtrise sanitaire doit rester à jour.',
        },
      ],
    });
  });
});
