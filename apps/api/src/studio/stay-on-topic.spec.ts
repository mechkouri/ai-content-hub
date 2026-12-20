import { buildPrompt } from './content-prompts';
import { optionsSchema, sanitizeSlug } from './content-schemas';

describe('the page address keeps the focus keyword', () => {
  it('leaves a slug that already has the keyword alone', () => {
    expect(sanitizeSlug('agence-web-marrakech-creation-site', 'x', 'agence web Marrakech')).toBe(
      'agence-web-marrakech-creation-site',
    );
  });

  it('puts the keyword in when the model garbled or left it out', () => {
    expect(sanitizeSlug('agence-web-marrach-creation-site-seo', 'x', 'agence web Marrakech')).toBe(
      'agence-web-marrakech-creation-site-seo',
    );
    expect(sanitizeSlug('creation-site-rapide', 'x', 'Agence web Marrakech')).toBe(
      'agence-web-marrakech-creation-site-rapide',
    );
  });

  it('never goes over 75 characters or cuts a word', () => {
    const long = 'un-tres-long-titre-' + 'mot-'.repeat(30);
    const s = sanitizeSlug(long, 'x', 'normes HACCP');
    expect(s.startsWith('normes-haccp-')).toBe(true);
    expect(s.length).toBeLessThanOrEqual(75);
    expect(s.endsWith('-')).toBe(false);
  });

  it('is unchanged without a keyword, or with one that has no usable letters', () => {
    expect(sanitizeSlug('open-day', 'x')).toBe('open-day');
    expect(sanitizeSlug('open-day', 'x', 'يوم الأبواب')).toBe('open-day');
  });
});

describe('natural voice stays about the business', () => {
  const prompt = buildPrompt('ARTICLE', {
    orgName: 'MediaElegant',
    brand: null,
    source: { title: 'MediaElegant' },
    facts: [{ ref: 'F1', kind: 'feature', value: 'Création de sites web' }],
    language: 'fr',
    options: optionsSchema.parse({ primaryKeyword: 'agence web Marrakech', voice: 'natural' }),
  }).prompt;

  it('forbids sections that are a generic story unrelated to the business', () => {
    expect(prompt).toMatch(/EVERY section.*about the business/is);
    expect(prompt).toMatch(/never.*(unrelated|general) (story|scene)/i);
  });

  it('forbids a stray line after the last section and sticking words together', () => {
    expect(prompt).toMatch(/no line after the last section/i);
    expect(prompt).toMatch(/proofread|never glue|spelling/i);
  });
});
