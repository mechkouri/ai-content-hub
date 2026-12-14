import { comparePages } from './compare';
import { buildPlanPrompt } from './plan';

const page = (title: string, body: string) =>
  `<html><head><title>${title}</title></head><body>${body}</body></html>`;

describe('comparing your page with the one above you', () => {
  const mine = page('Our shop', '<h1>Welcome</h1><h2>Cleaning plan</h2><p>We clean kitchens.</p>');
  const theirs = page(
    'Cleaning plan for restaurants',
    '<h1>Cleaning plan</h1><h2>Cleaning plan</h2><h2>How often to disinfect fridges?</h2><h2>Contact</h2><p>words words</p>',
  );

  it('shows both sides and the topics only the other page covers', () => {
    const r = comparePages(mine, theirs, 'cleaning plan');
    expect(r.theirs).toMatchObject({ title: true, h1: true, questions: true, schema: false });
    expect(r.mine).toMatchObject({ title: false, h1: false, subheading: true });
    expect(r.mine!.words).toBeGreaterThan(0);
    expect(r.topics).toEqual(['How often to disinfect fridges?']);
  });

  it('still describes the other page when you have none', () => {
    const r = comparePages(null, theirs, 'cleaning plan');
    expect(r.mine).toBeNull();
    expect(r.topics).toContain('How often to disinfect fridges?');
  });
});

describe('a plan built from real searches', () => {
  it('hands the searches to the AI', () => {
    const { prompt, system } = buildPlanPrompt({
      business: 'HACCP software',
      language: 'fr',
      siteName: 'x',
      searches: ['fiche de reception'],
    });
    expect(prompt).toContain('"realSearches":["fiche de reception"]');
    expect(system).toContain('realSearches');
  });
});
