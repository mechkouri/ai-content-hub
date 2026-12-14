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

/** What is wrong with a new password, or null when it can be saved. */
export function passwordProblem(password: string, again: string): 'short' | 'different' | null {
  if (password.length < PASSWORD_MIN) return 'short';
  return password === again ? null : 'different';
}
