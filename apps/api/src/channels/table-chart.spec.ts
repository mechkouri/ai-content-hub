import { articleHtml } from './article-html';
import { chartOf } from './table-chart';

// The final page has its own copy (the web app and the API are built apart): both must agree.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const web = require('../../../web/src/lib/table-chart') as { chartOf: typeof chartOf };

const head = ['Produit', 'Durée'];
const cases: [string, string[][], number[] | null][] = [
  [
    'a number with one unit',
    [
      ['Lait', '3 jours'],
      ['Beurre', '12 jours'],
    ],
    [25, 100],
  ],
  [
    'French decimals and thousands',
    [
      ['A', '1 200 €'],
      ['B', '600,5 €'],
    ],
    [100, 50],
  ],
  [
    'text',
    [
      ['A', 'oui'],
      ['B', 'non'],
    ],
    null,
  ],
  [
    'different units',
    [
      ['A', '3 jours'],
      ['B', '2 heures'],
    ],
    null,
  ],
  [
    'ranges, limits and negative values',
    [
      ['A', '0 à 4 °C'],
      ['B', '-18 °C'],
    ],
    null,
  ],
  [
    'years',
    [
      ['A', '2004'],
      ['B', '2006'],
    ],
    null,
  ],
  [
    'a comma that may mean thousands',
    [
      ['A', '1,200'],
      ['B', '900'],
    ],
    null,
  ],
  [
    'equal values',
    [
      ['A', '5 %'],
      ['B', '5 %'],
    ],
    null,
  ],
  ['a single row', [['A', '5 %']], null],
];

describe('a bar chart drawn from a table', () => {
  it.each(cases)('%s', (_name, rows, percents) => {
    for (const make of [chartOf, web.chartOf]) {
      expect(make(head, rows)?.bars.map((b) => b.percent) ?? null).toEqual(percents);
    }
  });

  it('shows the values exactly as written and uses the first numeric column', () => {
    const out = chartOf(
      ['Plat', 'Note', 'Temps'],
      [
        ['**Soupe**', 'chaude', '10 min'],
        ['Tarte', 'froide', '40 min'],
      ],
    )!;
    expect(out.title).toBe('Temps');
    expect(out.bars[0]).toEqual({ name: 'Soupe', value: '10 min', percent: 25 });
  });

  it('is added after the table in the website HTML, with text escaped', () => {
    const body = '| P | Durée |\n| --- | --- |\n| <b>x | 3 j |\n| y | 6 j |';
    const html = articleHtml({ sections: [{ heading: 'h', body }], faq: [] });
    expect(html).toMatch(/<\/table>\s*<figure/);
    expect(html).toContain('width:50%');
    expect(html).not.toContain('<b>x');
  });
});
