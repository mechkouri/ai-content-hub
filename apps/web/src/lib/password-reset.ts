export const PASSWORD_MIN = 8;

/** Where the link in the email brings the person back. It must be allowed in Supabase (see docs/HOSTING.md). */
export const resetAddress = (origin: string) => `${origin.replace(/\/+$/, '')}/reset-password`;

/** Supabase reports a used or expired link in the part of the address after `#` (or after `?`). */
export function linkFailed(hash: string, search: string): boolean {
  return [hash.replace(/^#/, ''), search.replace(/^\?/, '')].some((part) => {
    const p = new URLSearchParams(part);
    return p.has('error') || p.has('error_code');
  });
}

/** Supabase refuses to send another email for a while (too many sent recently). */
export function emailLimitHit(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown };
  return (
    e.code === 'over_email_send_rate_limit' ||
    (typeof e.message === 'string' && /email rate limit/i.test(e.message))
  );
}

/** The code Supabase emails to confirm a password change: 6 to 8 digits. */
export const codeProblem = (code: string): 'invalid' | null =>
  /^[0-9]{6,8}$/.test(code.trim()) ? null : 'invalid';

/** What is wrong with a new password, or null when it can be saved. */
export function passwordProblem(password: string, again: string): 'short' | 'different' | null {
  if (password.length < PASSWORD_MIN) return 'short';
  return password === again ? null : 'different';
}
