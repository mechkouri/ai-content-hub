/** The note the server keeps on a post that was taken off its channel (the post itself is stored as cancelled). */
export const WITHDRAWN_NOTE = 'Withdrawn';

/** Whether this post was withdrawn from its channel, as opposed to cancelled before it went out. */
export function isWithdrawn(job: { status: string; lastError: string | null }): boolean {
  return job.status === 'CANCELLED' && !!job.lastError?.startsWith(WITHDRAWN_NOTE);
}
