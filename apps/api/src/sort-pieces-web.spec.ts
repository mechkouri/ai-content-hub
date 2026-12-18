/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const sortLib = require('../../web/src/lib/sort-pieces') as {
  sortPieces: <T extends SortRow>(sortList: T[], mode: string) => T[];
  SORT_MODES: string[];
};

interface SortRow {
  id: string;
  title: string;
  createdAt: string;
  scheduledFor: string | null;
}
const sortRow = (
  id: string,
  title: string,
  createdAt: string,
  scheduledFor: string | null = null,
): SortRow => ({
  id,
  title,
  createdAt,
  scheduledFor,
});
const sortList = [
  sortRow('a', 'Zebra tips', '2026-12-02T10:00:00Z'),
  sortRow('b', 'apple guide', '2026-12-03T10:00:00Z', '2027-02-01T10:00:00Z'),
  sortRow('c', 'École ouverte', '2026-12-01T10:00:00Z', '2027-01-01T10:00:00Z'),
];
const sortedIds = (mode: string) => sortLib.sortPieces(sortList, mode).map((r) => r.id);

describe('sortLib the content sortList', () => {
  it('offers newest first as the first choice', () => {
    expect(sortLib.SORT_MODES).toEqual(['newest', 'oldest', 'title', 'scheduled']);
  });

  it('puts the newest or the oldest first', () => {
    expect(sortedIds('newest')).toEqual(['b', 'a', 'c']);
    expect(sortedIds('oldest')).toEqual(['c', 'a', 'b']);
  });

  it('sorts titles alphabetically, ignoring case and accents', () => {
    expect(sortedIds('title')).toEqual(['b', 'c', 'a']);
  });

  it('puts the soonest scheduled first and the unscheduled last', () => {
    expect(sortedIds('scheduled')).toEqual(['c', 'b', 'a']);
  });

  it('keeps the original sortList and an unknown choice unchanged', () => {
    const copy = [...sortList];
    sortLib.sortPieces(sortList, 'title');
    expect(sortList).toEqual(copy);
    expect(sortedIds('nonsense')).toEqual(['a', 'b', 'c']);
  });
});
