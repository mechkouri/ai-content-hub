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
