import { buildPrompt } from './content-prompts';
import { optionsSchema } from './content-schemas';

const base = {
  orgName: 'Top in Morocco',
  brand: null,
  source: { title: 'TopInMorocco' },
  facts: [{ ref: 'F1', kind: 'feature', value: 'Free trip planner' }],
  language: 'en' as const,
};
const post = (kind: 'INSTAGRAM' | 'FACEBOOK' | 'LINKEDIN' | 'ARTICLE', over: object = {}) =>
  buildPrompt(kind, { ...base, options: optionsSchema.parse(over) }).prompt;

describe('posts with a different angle', () => {
  it('asks for the chosen angle and for facts only', () => {
    const p = post('INSTAGRAM', { angle: 'myth' });
    expect(p).toMatch(/ANGLE FOR THIS POST/);
    expect(p).toMatch(/myth/i);
    expect(p).toMatch(/only the verified facts/i);
  });

  it('has a different angle text for each choice', () => {
    const texts = (['tip', 'question', 'myth', 'story', 'checklist', 'offer'] as const).map((a) =>
      post('FACEBOOK', { angle: a })
        .split('\n')
        .find((l) => l.startsWith('ANGLE FOR THIS POST')),
    );
    expect(new Set(texts).size).toBe(6);
  });

  it('adds nothing without an angle, and never changes an article', () => {
    expect(post('LINKEDIN')).not.toMatch(/ANGLE FOR THIS POST/);
    expect(post('ARTICLE', { angle: 'tip' })).not.toMatch(/ANGLE FOR THIS POST/);
  });

  it('rejects an angle it does not know', () => {
    expect(() => optionsSchema.parse({ angle: 'insult' })).toThrow();
  });
});
