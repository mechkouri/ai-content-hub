export const cleanEmail = (v: string) => v.trim().toLowerCase();

/** What is wrong with a new sign-in address, or null when a confirmation email can be sent to it. */
export function emailProblem(next: string, current: string): 'invalid' | 'same' | null {
  const email = cleanEmail(next);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'invalid';
  return email === cleanEmail(current) ? 'same' : null;
}
