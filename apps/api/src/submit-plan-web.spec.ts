/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { submitSteps, dateProblem, skipAlreadyPosted, providersFor } =
  require('../../web/src/lib/submit-plan') as {
    submitSteps: (approval: string, when: 'now' | 'date') => string[];
    dateProblem: (value: string, now?: Date) => 'missing' | 'past' | null;
    skipAlreadyPosted: (
      channels: { id: string; name: string }[],
      queuedNames: string[],
    ) => string[];
    providersFor: (kind: string) => string[];
  };

describe('one-button submit', () => {
  it('goes through every step a draft needs, in order, to publish now', () => {
    expect(submitSteps('DRAFT', 'now')).toEqual(['submit', 'approve', 'queue']);
    expect(submitSteps('CHANGES_REQUESTED', 'now')).toEqual(['submit', 'approve', 'queue']);
  });

  it('plans the date before queueing for a later date', () => {
    expect(submitSteps('DRAFT', 'date')).toEqual(['submit', 'approve', 'schedule', 'queue']);
  });

  it('skips what is already done', () => {
    expect(submitSteps('IN_REVIEW', 'now')).toEqual(['approve', 'queue']);
    expect(submitSteps('APPROVED', 'now')).toEqual(['queue']);
    expect(submitSteps('APPROVED', 'date')).toEqual(['schedule', 'queue']);
  });

  it('checks the date', () => {
    const now = new Date('2026-12-20T12:00:00');
    expect(dateProblem('', now)).toBe('missing');
    expect(dateProblem('not a date', now)).toBe('missing');
    expect(dateProblem('2026-12-20T11:59', now)).toBe('past');
    expect(dateProblem('2026-12-20T12:00', now)).toBe('past');
    expect(dateProblem('2026-12-21T09:00', now)).toBeNull();
  });

  it('does not queue again the channels the schedule already queued by itself', () => {
    const channels = [
      { id: 'a', name: 'Site' },
      { id: 'b', name: 'Blog' },
    ];
    expect(skipAlreadyPosted(channels, ['Site'])).toEqual(['b']);
    expect(skipAlreadyPosted(channels, [])).toEqual(['a', 'b']);
    expect(skipAlreadyPosted(channels, ['Site', 'Blog'])).toEqual([]);
  });

  it('offers only the channels that can take this kind of content', () => {
    expect(providersFor('ARTICLE')).toEqual(['TEST', 'WORDPRESS', 'WEBSITE']);
    expect(providersFor('INSTAGRAM')).toEqual(['TEST', 'INSTAGRAM']);
    expect(providersFor('FACEBOOK')).toContain('FACEBOOK');
    expect(providersFor('LINKEDIN')).not.toContain('WORDPRESS');
    expect(providersFor('UNKNOWN')).toEqual(['TEST']);
  });
});
