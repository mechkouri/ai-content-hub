/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { emailProblem, cleanEmail } = require('../../web/src/lib/email-change') as {
  emailProblem: (next: string, current: string) => 'invalid' | 'same' | null;
  cleanEmail: (v: string) => string;
};

describe('changing the sign-in email', () => {
  it('trims and lower-cases what was typed', () => {
    expect(cleanEmail('  Said@Example.COM ')).toBe('said@example.com');
  });

  it('accepts a different, well-formed address', () => {
    expect(emailProblem('new@example.com', 'old@example.com')).toBeNull();
    expect(emailProblem(' NEW@Example.com', 'old@example.com')).toBeNull();
  });

  it('refuses an address that is not an email', () => {
    for (const bad of ['', 'nobody', 'a@b', 'a b@c.com', '@c.com', 'a@@c.com']) {
      expect(emailProblem(bad, 'old@example.com')).toBe('invalid');
    }
  });

  it('refuses the address the account already has, however it is typed', () => {
    expect(emailProblem('OLD@example.com ', 'old@example.com')).toBe('same');
  });
});
