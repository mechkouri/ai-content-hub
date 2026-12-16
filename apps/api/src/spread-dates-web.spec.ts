/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { spreadDates } = require('../../web/src/lib/spread-dates') as {
  spreadDates: (count: number, taken: Date[], time: string, now: Date) => Date[];
};

const day = (d: Date) => [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];

describe('dates for scheduling everything at once', () => {
  const now = new Date(2026, 11, 30, 22, 0);

  it('gives one item a day from tomorrow, across the new year', () => {
    expect(spreadDates(3, [], '09:30', now).map(day)).toEqual([
      [12, 31, 9, 30],
      [1, 1, 9, 30],
      [1, 2, 9, 30],
    ]);
  });

  it('skips days that already have something', () => {
    const taken = [new Date(2026, 11, 31, 18, 0), new Date(2027, 0, 2, 7, 0)];
    expect(spreadDates(2, taken, '09:00', now).map(day)).toEqual([
      [1, 1, 9, 0],
      [1, 3, 9, 0],
    ]);
  });

  it('gives nothing for nothing or for a time that is not one', () => {
    expect(spreadDates(0, [], '09:00', now)).toEqual([]);
    expect(spreadDates(2, [], '', now)).toEqual([]);
  });
});
