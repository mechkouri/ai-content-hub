import { articleText, compareText, wordsOf } from './originality';

const para = (s: string) => s.repeat(1);
const A =
  'Les abeilles produisent du miel en transformant le nectar des fleurs. Chaque ruche abrite des milliers d’ouvrières qui travaillent ensemble toute la saison.';

describe('wordsOf', () => {
  it('lowercases, drops accents and punctuation', () => {
    expect(wordsOf('Été, ÉTÉ! C’est l’été.')).toEqual(['ete', 'ete', 'c', 'est', 'l', 'ete']);
  });
  it('keeps Arabic letters', () => {
    expect(wordsOf('مرحبا بالعالم.')).toEqual(['مرحبا', 'بالعالم']);
  });
});

describe('articleText', () => {
  it('joins the readable parts and skips the address and meta fields', () => {
    const text = articleText({
      slug: 'do-not-count-this-slug',
      seoTitle: 'Title for search',
      h1: 'Main title',
      introduction: 'Intro text.',
      sections: [
        { heading: 'One', body: 'Body one.', subsections: [{ heading: 'Sub', body: 'Sub body.' }] },
      ],
      conclusion: 'The end.',
    });
    expect(text).toContain('Main title');
    expect(text).toContain('Sub body.');
    expect(text).toContain('The end.');
    expect(text).not.toContain('do-not-count');
    expect(text).not.toContain('Title for search');
  });
  it('reads post text too', () => {
    expect(articleText({ caption: 'Hello world today', hashtags: ['#a'] })).toContain(
      'Hello world',
    );
  });
});

describe('compareText', () => {
  it('finds nothing in unrelated texts', () => {
    const r = compareText(A, [
      {
        id: '1',
        title: 'Cars',
        text: 'Une voiture électrique consomme moins de carburant fossile et rejette moins de gaz polluants dans les villes.',
      },
    ]);
    expect(r.matches).toEqual([]);
    expect(r.verdict).toBe('original');
  });
  it('flags a text that is mostly copied', () => {
    const r = compareText(A, [{ id: '1', title: 'Bees', text: para(A) + ' Une phrase en plus.' }]);
    expect(r.matches[0]).toMatchObject({ id: '1', title: 'Bees' });
    expect(r.matches[0]!.share).toBeGreaterThan(0.9);
    expect(r.verdict).toBe('copied');
    expect(r.matches[0]!.sample.split(' ').length).toBeGreaterThanOrEqual(7);
  });
  it('calls a partial overlap similar and ranks the closest first', () => {
    const half =
      'Les abeilles produisent du miel en transformant le nectar des fleurs. Une autre partie totalement différente sur la pluie et le vent du nord qui souffle.';
    const r = compareText(A, [
      {
        id: 'weak',
        title: 'Weak',
        text: 'Les abeilles produisent du miel en transformant le nectar. Rien d’autre ici que du texte neuf.',
      },
      { id: 'half', title: 'Half', text: half },
    ]);
    expect(r.matches.map((m) => m.id)[0]).toBe('half');
    expect(r.verdict).toBe('similar');
  });
  it('ignores tiny overlaps of common phrases', () => {
    const r = compareText('Il était une fois un roi très sage qui vivait seul.', [
      { id: '1', title: 'x', text: 'Il était une fois un roi' },
    ]);
    expect(r.matches).toEqual([]);
  });
  it('keeps at most five matches', () => {
    const others = Array.from({ length: 9 }, (_, i) => ({
      id: String(i),
      title: `T${i}`,
      text: A,
    }));
    expect(compareText(A, others).matches).toHaveLength(5);
  });
  it('handles empty input', () => {
    expect(compareText('', [{ id: '1', title: 'x', text: A }]).verdict).toBe('original');
  });
  it('reports how much comes from the source separately', () => {
    const r = compareText(A, [], A);
    expect(r.sourceShare).toBeGreaterThan(0.9);
    expect(r.verdict).toBe('original');
  });
});

import { NotFoundException } from '@nestjs/common';
import { OriginalityService } from './originality';

describe('OriginalityService', () => {
  const piece = {
    kind: 'ARTICLE',
    language: 'fr',
    content: { h1: 'Abeilles', introduction: A },
    source: {
      originalText:
        'Un tout autre texte sur les voitures électriques et la recharge rapide des batteries.',
    },
  };
  const make = (found: unknown, others: unknown[]) => {
    const findMany = jest.fn().mockResolvedValue(others);
    const findFirst = jest.fn().mockResolvedValue(found);
    return {
      svc: new OriginalityService({ contentPiece: { findFirst, findMany } } as never),
      findFirst,
      findMany,
    };
  };

  it('compares only within the organization, kind and language', async () => {
    const { svc, findFirst, findMany } = make(piece, [
      { id: 'b', title: 'Copie', content: { introduction: A } },
    ]);
    const r = await svc.check('org1', 'p1');
    expect(findFirst.mock.calls[0]![0].where).toEqual({ id: 'p1', organizationId: 'org1' });
    expect(findMany.mock.calls[0]![0].where).toEqual({
      organizationId: 'org1',
      kind: 'ARTICLE',
      language: 'fr',
      id: { not: 'p1' },
    });
    expect(r.verdict).toBe('copied');
    expect(r.matches[0]!.title).toBe('Copie');
  });
  it('checks the unsaved draft when one is given', async () => {
    const { svc } = make(piece, [{ id: 'b', title: 'Copie', content: { introduction: A } }]);
    const r = await svc.check('org1', 'p1', {
      introduction: 'Un texte tout neuf sans aucun rapport avec le reste des articles publiés ici.',
    });
    expect(r.verdict).toBe('original');
  });
  it('is not found for another organization’s piece', async () => {
    const { svc } = make(null, []);
    await expect(svc.check('org1', 'p1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
