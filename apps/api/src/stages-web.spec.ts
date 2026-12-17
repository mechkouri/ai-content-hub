/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { stageOf, stageCounts } = require('../../web/src/lib/stages') as {
  stageOf: (p: { approvalStatus: string; scheduledFor: string | null }) => string;
  stageCounts: (
    list: { approvalStatus: string; scheduledFor: string | null }[],
  ) => [string, number][];
};

const piece = (approvalStatus: string, scheduledFor: string | null = null) => ({
  approvalStatus,
  scheduledFor,
});

describe('where each piece of content is', () => {
  it('names the next step', () => {
    expect(stageOf(piece('DRAFT'))).toBe('draft');
    expect(stageOf(piece('CHANGES_REQUESTED'))).toBe('draft');
    expect(stageOf(piece('IN_REVIEW'))).toBe('review');
    expect(stageOf(piece('APPROVED'))).toBe('ready');
    expect(stageOf(piece('APPROVED', '2026-12-20T09:00:00Z'))).toBe('scheduled');
  });

  it('counts only the stages that have something, in working order', () => {
    const list = [piece('APPROVED'), piece('DRAFT'), piece('DRAFT')];
    expect(stageCounts(list)).toEqual([
      ['draft', 2],
      ['ready', 1],
    ]);
    expect(stageCounts([])).toEqual([]);
  });
});

describe('the next one to finish', () => {
  const { nextToFinish } = require('../../web/src/lib/stages') as {
    nextToFinish: (
      list: { id: string; approvalStatus: string; scheduledFor: string | null }[],
      current: string,
    ) => { id: string; left: number } | null;
  };
  const named = (id: string, approvalStatus = 'DRAFT') => ({
    id,
    approvalStatus,
    scheduledFor: null,
  });

  it('follows the list order and starts again at the top', () => {
    const list = [named('a'), named('b', 'APPROVED'), named('c', 'IN_REVIEW'), named('d')];
    expect(nextToFinish(list, 'a')).toEqual({ id: 'c', left: 2 });
    expect(nextToFinish(list, 'd')).toEqual({ id: 'a', left: 2 });
  });

  it('moves on from a piece that was just approved', () => {
    const list = [named('a'), named('b', 'APPROVED'), named('c')];
    expect(nextToFinish(list, 'b')).toEqual({ id: 'c', left: 2 });
  });

  it('offers nothing when no other piece is waiting', () => {
    expect(nextToFinish([named('a')], 'a')).toBeNull();
    expect(nextToFinish([named('a', 'APPROVED')], 'a')).toBeNull();
    expect(nextToFinish([], 'a')).toBeNull();
  });
});

describe('content posted by hand', () => {
  const { stageOf } = require('../../web/src/lib/stages') as {
    stageOf: (p: {
      approvalStatus: string;
      scheduledFor: string | null;
      postedAt?: string | null;
    }) => string;
  };

  it('is shown as posted, unless it was edited back to a draft', () => {
    const at = '2026-12-17T10:00:00.000Z';
    expect(stageOf({ approvalStatus: 'APPROVED', scheduledFor: at, postedAt: at })).toBe('posted');
    expect(stageOf({ approvalStatus: 'DRAFT', scheduledFor: null, postedAt: at })).toBe('draft');
  });
});
