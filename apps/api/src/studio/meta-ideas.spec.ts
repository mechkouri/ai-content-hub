import { cleanMetaIdeas } from './meta-ideas';

describe('keyword and meta tags for the calendar', () => {
  it('gives one entry per title, in order, within the lengths and without new figures', () => {
    const out = cleanMetaIdeas(['A', 'B', 'C'], {
      rows: [
        { n: 2, keyword: 'k'.repeat(120), metaTitle: 'Titre B', metaDescription: 'Gagnez 40%' },
        { n: 1, keyword: 'mot', metaTitle: 'x'.repeat(90), metaDescription: 'Une description.' },
        { n: 9, keyword: 'nulle part', metaTitle: '', metaDescription: '' },
      ],
    });
    expect(out).toHaveLength(3);
    expect(out[0].keyword).toBe('mot');
    expect(out[0].metaTitle.length).toBeLessThanOrEqual(60);
    expect(out[1]).toEqual({ keyword: 'k'.repeat(80), metaTitle: 'Titre B', metaDescription: '' });
    expect(out[2]).toEqual({ keyword: '', metaTitle: '', metaDescription: '' });
  });
});
