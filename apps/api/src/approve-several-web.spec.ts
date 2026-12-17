/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { approveSteps, approvable, needsAttention } =
  require('../../web/src/lib/approve-several') as {
    approveSteps: (role: string | null, piece: Item) => string[];
    approvable: (role: string | null, list: Item[], held: Set<string>) => Item[];
    needsAttention: (list: Item[], held: Set<string>) => Item[];
  };

interface Item {
  id: string;
  approvalStatus: string;
  status: string;
  warnings: unknown[];
}

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  approvalStatus: 'DRAFT',
  status: 'DRAFT',
  warnings: [],
  ...over,
});

describe('approving several at once', () => {
  it('sends a draft for approval first, then approves it', () => {
    expect(approveSteps('OWNER', item('a'))).toEqual(['submit', 'approve']);
    expect(approveSteps('ADMIN', item('a', { approvalStatus: 'IN_REVIEW' }))).toEqual(['approve']);
  });

  it('only lets an approver approve what was sent to them, and others nothing', () => {
    expect(approveSteps('APPROVER', item('a'))).toEqual([]);
    expect(approveSteps('APPROVER', item('a', { approvalStatus: 'IN_REVIEW' }))).toEqual([
      'approve',
    ]);
    expect(approveSteps('EDITOR', item('a'))).toEqual([]);
    expect(approveSteps(null, item('a'))).toEqual([]);
  });

  it('leaves out anything that still needs a person to look', () => {
    const list = [
      item('ok'),
      item('claims', { status: 'NEEDS_REVIEW' }),
      item('warned', { warnings: [{}] }),
      item('sent-back', { approvalStatus: 'CHANGES_REQUESTED' }),
      item('done', { approvalStatus: 'APPROVED' }),
      item('twin'),
    ];
    expect(approvable('OWNER', list, new Set(['twin'])).map((p) => p.id)).toEqual(['ok']);
  });

  it('lists what a person has to open before it can be approved', () => {
    const list = [
      item('ok'),
      item('claims', { status: 'NEEDS_REVIEW' }),
      item('warned', { warnings: [{}], approvalStatus: 'IN_REVIEW' }),
      item('sent-back', { approvalStatus: 'CHANGES_REQUESTED' }),
      item('done', { approvalStatus: 'APPROVED', warnings: [{}] }),
      item('twin'),
    ];
    expect(needsAttention(list, new Set(['twin'])).map((p) => p.id)).toEqual([
      'claims',
      'warned',
      'sent-back',
      'twin',
    ]);
  });
});
