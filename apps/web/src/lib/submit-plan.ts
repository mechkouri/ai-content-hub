export type SubmitStep = 'submit' | 'approve' | 'schedule' | 'queue';

/** The steps one "Submit" click goes through, from where the article is now. */
export function submitSteps(approval: string, when: 'now' | 'date'): SubmitStep[] {
  const steps: SubmitStep[] = [];
  if (approval === 'DRAFT' || approval === 'CHANGES_REQUESTED') steps.push('submit');
  if (approval !== 'APPROVED') steps.push('approve');
  if (when === 'date') steps.push('schedule');
  steps.push('queue');
  return steps;
}

/** What is wrong with the chosen date and time (a value from a datetime-local field), if anything. */
export function dateProblem(value: string, now: Date = new Date()): 'missing' | 'past' | null {
  const at = new Date(value);
  if (!value || Number.isNaN(at.getTime())) return 'missing';
  return at.getTime() <= now.getTime() ? 'past' : null;
}

/** Planning a date can post to some channels by itself; those must not be queued a second time. */
export function skipAlreadyPosted(
  channels: { id: string; name: string }[],
  queuedNames: string[],
): string[] {
  const done = new Set(queuedNames);
  return channels.filter((c) => !done.has(c.name)).map((c) => c.id);
}

/** The channel types that can publish each kind of content (the test channel takes anything). */
export function providersFor(kind: string): string[] {
  const own: Record<string, string[]> = {
    ARTICLE: ['WORDPRESS', 'WEBSITE'],
    INSTAGRAM: ['INSTAGRAM'],
    FACEBOOK: ['FACEBOOK'],
    LINKEDIN: ['LINKEDIN'],
  };
  return ['TEST', ...(own[kind] ?? [])];
}
