import { approvalGate, MIN_AUTO_SCORE, postGate } from './auto-approve';

const good = {
  piece: { status: 'READY', warnings: [] as unknown[] },
  seoScore: 90,
  seoChecks: [
    { id: 'word-count', ok: true },
    { id: 'title-length', ok: true },
  ],
};

describe('the automatic quality check before approval', () => {
  it('passes an article with no flagged claim, a good SEO score and enough words', () => {
    expect(approvalGate(good)).toEqual({ ok: true });
  });

  it('holds an article whose facts check found claims to review', () => {
    expect(approvalGate({ ...good, piece: { status: 'NEEDS_REVIEW', warnings: [] } }).ok).toBe(
      false,
    );
    expect(
      approvalGate({ ...good, piece: { status: 'READY', warnings: [{ claim: 'x' }] } }).ok,
    ).toBe(false);
  });

  it('holds an article under the minimum SEO score, or that is too short', () => {
    expect(approvalGate({ ...good, seoScore: MIN_AUTO_SCORE - 1 }).ok).toBe(false);
    expect(approvalGate({ ...good, seoScore: MIN_AUTO_SCORE }).ok).toBe(true);
    const short = { ...good, seoChecks: [{ id: 'word-count', ok: false }] };
    expect(approvalGate(short).ok).toBe(false);
  });

  it('holds anything it cannot read, instead of approving it', () => {
    expect(approvalGate({} as any).ok).toBe(false);
    expect(approvalGate(null as any).ok).toBe(false);
  });
});

describe('the automatic check before a post is approved', () => {
  it('passes a post with no flagged claim', () => {
    expect(postGate({ piece: { status: 'READY', warnings: [] } }).ok).toBe(true);
    expect(postGate({ piece: {} }).ok).toBe(true);
  });
  it('holds a post that needs review or has warnings, and anything unreadable', () => {
    expect(postGate({ piece: { status: 'NEEDS_REVIEW', warnings: [] } }).ok).toBe(false);
    expect(postGate({ piece: { status: 'READY', warnings: [{ id: 1 }] } }).ok).toBe(false);
    expect(postGate(null).ok).toBe(false);
    expect(postGate({}).ok).toBe(false);
  });
});
