export interface ProblemChannel {
  id: string;
  name: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  lastError: string | null;
}

export interface ProblemJob {
  id: string;
  contentId: string;
  channelId: string;
  status: string;
  lastError: string | null;
  payload: { title?: string } | null;
}

export interface PublishProblem {
  key: string;
  kind: 'channel' | 'job';
  href: string;
  title: string;
  detail: string | null;
}

/**
 * What the dashboard should warn about: channels that need reconnecting, then posts that failed.
 * A paused channel and a cancelled post were chosen on purpose, so they are not problems. A failed post on a
 * channel that already needs reconnecting is left out: reconnecting is the fix, and it would only repeat.
 */
export function publishProblems(
  channels: ProblemChannel[],
  jobs: ProblemJob[],
  titleOf: (contentId: string) => string | undefined,
): PublishProblem[] {
  const broken = channels.filter((c) => c.status === 'ERROR');
  const brokenIds = new Set(broken.map((c) => c.id));
  return [
    ...broken.map((c) => ({
      key: `channel-${c.id}`,
      kind: 'channel' as const,
      href: '/channels',
      title: c.name,
      detail: c.lastError,
    })),
    ...jobs
      .filter((j) => j.status === 'FAILED' && !brokenIds.has(j.channelId))
      .map((j) => ({
        key: `job-${j.id}`,
        kind: 'job' as const,
        href: `/studio/${j.contentId}`,
        title: titleOf(j.contentId) ?? j.payload?.title ?? '',
        detail: j.lastError,
      })),
  ];
}
