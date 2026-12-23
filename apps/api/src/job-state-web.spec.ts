/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const jobState = require('../../web/src/lib/job-state') as {
  isWithdrawn: (job: { status: string; lastError: string | null }) => boolean;
};

describe('a post that was withdrawn from its channel', () => {
  it('is a cancelled post with the withdrawn note', () => {
    expect(
      jobState.isWithdrawn({ status: 'CANCELLED', lastError: 'Withdrawn from the website' }),
    ).toBe(true);
  });

  it('is not any other cancelled, failed or published post', () => {
    expect(jobState.isWithdrawn({ status: 'CANCELLED', lastError: 'Cancelled' })).toBe(false);
    expect(jobState.isWithdrawn({ status: 'CANCELLED', lastError: null })).toBe(false);
    expect(
      jobState.isWithdrawn({ status: 'FAILED', lastError: 'Withdrawn from the website' }),
    ).toBe(false);
    expect(jobState.isWithdrawn({ status: 'PUBLISHED', lastError: null })).toBe(false);
  });
});
