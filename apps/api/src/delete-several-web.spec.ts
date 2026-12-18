/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const dels = require('../../web/src/lib/delete-several') as {
  deletable: <T extends Row>(list: T[]) => T[];
  removeAll: (
    ids: string[],
    remove: (id: string) => Promise<unknown>,
  ) => Promise<{ removed: string[]; failed: string[] }>;
};

interface Row {
  id: string;
  scheduledFor: string | null;
  postedAt?: string | null;
}
const row = (id: string, over: Partial<Row> = {}): Row => ({ id, scheduledFor: null, ...over });

describe('deleting several drafts', () => {
  it('offers drafts and approved pieces, never what is scheduled or already posted', () => {
    const list = [
      row('a'),
      row('b', { scheduledFor: '2027-01-01T10:00:00Z' }),
      row('c', { postedAt: '2026-12-01T10:00:00Z' }),
      row('d'),
    ];
    expect(dels.deletable(list).map((r) => r.id)).toEqual(['a', 'd']);
  });

  it('removes them one after the other and says which worked', async () => {
    const order: string[] = [];
    const out = await dels.removeAll(['a', 'b', 'c'], async (id) => {
      order.push(id);
      if (id === 'b') throw new Error('refused');
    });
    expect(order).toEqual(['a', 'b', 'c']);
    expect(out).toEqual({ removed: ['a', 'c'], failed: ['b'] });
  });
});
