import { ConflictException, NotFoundException } from '@nestjs/common';
import { decisionSchema } from './shared.controller';
import { ShareService } from './share.service';

const TOKEN = 'a'.repeat(32);

function make(piece: Record<string, unknown> | null) {
  const row = piece && {
    id: 'a1',
    organizationId: 'org1',
    kind: 'ARTICLE',
    shareToken: TOKEN,
    approvalStatus: 'IN_REVIEW',
    submittedById: 'u1',
    ...piece,
  };
  const prisma: any = {
    contentPiece: { findUnique: jest.fn(async () => row) },
  };
  const approvals = {
    approve: jest.fn().mockResolvedValue({}),
    requestChanges: jest.fn().mockResolvedValue({}),
  };
  const svc = new ShareService(prisma, {} as any, approvals as any);
  return { svc, approvals };
}

describe('the client can answer from the share link', () => {
  it('says whether the article is waiting for an answer', async () => {
    expect((await make({}).svc.review(TOKEN)).canDecide).toBe(true);
    expect((await make({ approvalStatus: 'DRAFT' }).svc.review(TOKEN)).canDecide).toBe(false);
    expect((await make({ approvalStatus: 'APPROVED' }).svc.review(TOKEN)).canDecide).toBe(false);
    await expect(make(null).svc.review(TOKEN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(make({}).svc.review('short')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('approves as the person who sent it for review, naming the client', async () => {
    const { svc, approvals } = make({});
    await svc.decide(TOKEN, { decision: 'approve', name: 'Karim', comment: 'Parfait' });
    expect(approvals.approve).toHaveBeenCalledWith('org1', 'a1', 'u1', 'Client "Karim": Parfait');
    expect(approvals.requestChanges).not.toHaveBeenCalled();
  });

  it('approves without a comment', async () => {
    const { svc, approvals } = make({});
    await svc.decide(TOKEN, { decision: 'approve', name: 'Karim' });
    expect(approvals.approve).toHaveBeenCalledWith('org1', 'a1', 'u1', 'Client "Karim"');
  });

  it('sends it back with the client’s words', async () => {
    const { svc, approvals } = make({});
    await svc.decide(TOKEN, { decision: 'changes', name: 'Karim', comment: 'Changez le titre' });
    expect(approvals.requestChanges).toHaveBeenCalledWith(
      'org1',
      'a1',
      'u1',
      'Client "Karim": Changez le titre',
    );
  });

  it('answers only an article that is waiting for an answer', async () => {
    for (const approvalStatus of ['DRAFT', 'APPROVED', 'CHANGES_REQUESTED']) {
      const { svc, approvals } = make({ approvalStatus });
      await expect(
        svc.decide(TOKEN, { decision: 'approve', name: 'Karim' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(approvals.approve).not.toHaveBeenCalled();
    }
  });

  it('refuses when nobody sent it for review, since there is no one to answer as', async () => {
    const { svc, approvals } = make({ submittedById: null });
    await expect(svc.decide(TOKEN, { decision: 'approve', name: 'Karim' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(approvals.approve).not.toHaveBeenCalled();
  });

  it('checks what the client sends', () => {
    const ok = { decision: 'approve', name: 'Karim' };
    expect(decisionSchema.safeParse(ok).success).toBe(true);
    expect(decisionSchema.safeParse({ ...ok, name: ' ' }).success).toBe(false);
    expect(decisionSchema.safeParse({ ...ok, name: 'x'.repeat(81) }).success).toBe(false);
    expect(decisionSchema.safeParse({ ...ok, decision: 'publish' }).success).toBe(false);
    expect(decisionSchema.safeParse({ ...ok, comment: 'x'.repeat(1001) }).success).toBe(false);
    // asking for changes without saying what to change helps nobody
    expect(decisionSchema.safeParse({ decision: 'changes', name: 'Karim' }).success).toBe(false);
    expect(
      decisionSchema.safeParse({ decision: 'changes', name: 'Karim', comment: 'Titre' }).success,
    ).toBe(true);
  });
});
