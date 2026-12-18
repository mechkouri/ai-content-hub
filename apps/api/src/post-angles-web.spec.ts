/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const angles = require('../../web/src/lib/post-angles') as {
  postPlan: (kinds: string[], perPlatform: number) => { kind: string; angle?: string }[];
  POSTS_PER_PLATFORM: number[];
};

describe('several posts from one document', () => {
  it('writes one post per platform by default', () => {
    expect(angles.postPlan(['INSTAGRAM', 'FACEBOOK'], 1)).toEqual([
      { kind: 'INSTAGRAM' },
      { kind: 'FACEBOOK' },
    ]);
  });

  it('gives each extra post of a platform its own angle, the first one none', () => {
    const plan = angles.postPlan(['INSTAGRAM'], 3);
    expect(plan.map((p) => p.angle)).toEqual([undefined, 'tip', 'question']);
  });

  it('keeps a website article to one, whatever the number', () => {
    const plan = angles.postPlan(['ARTICLE', 'LINKEDIN'], 3);
    expect(plan.filter((p) => p.kind === 'ARTICLE')).toHaveLength(1);
    expect(plan.filter((p) => p.kind === 'LINKEDIN')).toHaveLength(3);
  });

  it('stays between 1 and 5 posts and repeats no angle', () => {
    expect(angles.postPlan(['FACEBOOK'], 0)).toHaveLength(1);
    const five = angles.postPlan(['FACEBOOK'], 99);
    expect(five).toHaveLength(5);
    expect(new Set(five.map((p) => p.angle)).size).toBe(5);
    expect(angles.POSTS_PER_PLATFORM).toEqual([1, 3, 5]);
  });
});
