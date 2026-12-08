export {};
const lib = require('../../web/src/lib/calendar-table') as {
  parseCsv: (s: string) => string[][];
  rowsFromSheet: (s: unknown[][]) => any[] | null;
  spreadDates: (r: { date: string }[], start: string, rhythm: string) => { date: string }[];
  toIsoDate: (v: unknown) => string;
  templateCsv: (h: string[], sep: string) => string;
};

describe('the content calendar file', () => {
  it('reads CSV with quotes and either separator', () => {
    expect(lib.parseCsv('﻿a;b\r\n"x;y";"say ""hi"""\r\n')).toEqual([
      ['a', 'b'],
      ['x;y', 'say "hi"'],
    ]);
    expect(lib.parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('finds the columns by their names, in French too', () => {
    const rows = lib.rowsFromSheet([
      [
        'Date de publication',
        'Mot-clé principal',
        'Titre de l’article',
        'Titre méta',
        'Méta description',
      ],
      ['10/12/2026', 'haccp', 'Guide HACCP', 'Guide', 'Texte'],
      ['', '', '', '', ''],
    ]);
    expect(rows).toEqual([
      {
        date: '2026-12-10',
        keyword: 'haccp',
        title: 'Guide HACCP',
        metaTitle: 'Guide',
        metaDescription: 'Texte',
        instructions: '',
      },
    ]);
    expect(lib.rowsFromSheet([['colonne'], ['x']])).toBeNull();
    expect(lib.toIsoDate('31/02/2026')).toBe('');
    expect(lib.toIsoDate(new Date('2026-12-31T00:00:00Z'))).toBe('2026-12-31');
  });

  it('spreads dates at the chosen rhythm and writes a template it can read back', () => {
    const four = [1, 2, 3, 4].map(() => ({ date: '' }));
    expect(lib.spreadDates(four, '2026-12-30', 'three').map((r) => r.date)).toEqual([
      '2026-12-30',
      '2027-01-01',
      '2027-01-03',
      '2027-01-06',
    ]);
    expect(lib.parseCsv(lib.templateCsv(['Date', 'Titre'], ';'))).toEqual([['Date', 'Titre']]);
  });
});

describe('calendar counts', () => {
  const { en } = require('../../web/src/lib/i18n/messages') as {
    en: Record<string, string>;
  };

  it('uses the singular wording for exactly one', () => {
    const count = (lib as any).countKey;
    expect(count('cal.confirm', 1)).toBe('cal.confirmOne');
    expect(count('cal.imported', 2)).toBe('cal.importedMany');
    expect(en['cal.confirmOne']).toBe('Confirm the calendar ({n} article)');
    expect(en['cal.importedOne']).toBe('{n} row added. Check it, then confirm.');
  });
});
