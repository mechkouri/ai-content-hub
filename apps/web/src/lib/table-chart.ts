/**
 * A bar chart drawn from an article's own table, so a graph never shows anything the text does not say. It is only
 * drawn when a column holds plain numbers that can honestly be compared: same unit, no ranges, no years.
 * The API has the same rules in api/src/channels/table-chart.ts; a test keeps the two in step.
 */
export interface Chart {
  title: string;
  bars: { name: string; value: string; percent: number }[];
}

const NUMBER = /^(\d{1,3}(?:[   ]\d{3})+|\d+)(?:([.,])(\d+))?\s*([^\d\s.,][^\d]{0,11})?$/;
const plain = (s: string) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*+/g, '')
    .trim();

function read(cell: string) {
  const m = NUMBER.exec(cell);
  // "1,200" is twelve hundred in English and one point two in French: too risky to draw.
  if (!m || (m[2] === ',' && m[3].length === 3)) return null;
  return {
    n: Number(`${m[1].replace(/\D/g, '')}.${m[3] ?? 0}`),
    unit: (m[4] ?? '').trim().toLowerCase(),
  };
}

export function chartOf(head: string[], rows: string[][]): Chart | null {
  if (rows.length < 2 || rows.length > 12) return null;
  for (let col = 1; col < head.length; col++) {
    const cells = rows.map((r) => plain(r[col] ?? ''));
    const values = cells.map(read);
    if (values.some((v) => !v)) continue;
    const found = values as { n: number; unit: string }[];
    const numbers = found.map((v) => v.n);
    const max = Math.max(...numbers);
    const years = found.every((v) => !v.unit && v.n >= 1900 && v.n <= 2100);
    if (years || found.some((v) => v.unit !== found[0].unit) || max === Math.min(...numbers))
      continue;
    return {
      title: plain(head[col]),
      bars: rows.map((r, i) => ({
        name: plain(r[0] ?? ''),
        value: cells[i],
        percent: Math.round((numbers[i] / max) * 100),
      })),
    };
  }
  return null;
}
