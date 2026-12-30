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

// eslint-disable-next-line @typescript-eslint/no-var-requires
const reset = require('../../web/src/lib/password-reset') as {
  codeProblem: (code: string) => 'invalid' | null;
};

describe('the code emailed before a password change', () => {
  it('takes 6 to 8 digits, with spaces around them ignored', () => {
    expect(reset.codeProblem('123456')).toBeNull();
    expect(reset.codeProblem(' 123456 ')).toBeNull();
    expect(reset.codeProblem('12345678')).toBeNull();
  });
  it('refuses anything else', () => {
    for (const bad of ['', '12345', '123456789', 'abcdef', '12 3456', '١٢٣٤٥٦']) {
      expect(reset.codeProblem(bad)).toBe('invalid');
    }
  });
});

// eslint-disable-next-line @typescript-eslint/no-var-requires
const limit = require('../../web/src/lib/password-reset') as {
  emailLimitHit: (error: unknown) => boolean;
};

describe('the email sending limit', () => {
  it('is recognised from the error code or the message', () => {
    expect(limit.emailLimitHit({ code: 'over_email_send_rate_limit' })).toBe(true);
    expect(limit.emailLimitHit({ message: '429: email rate limit exceeded' })).toBe(true);
    expect(limit.emailLimitHit({ message: 'Email rate limit exceeded' })).toBe(true);
  });
  it('is not mistaken for other errors', () => {
    expect(limit.emailLimitHit({ code: 'invalid_credentials', message: 'Invalid login' })).toBe(
      false,
    );
    expect(limit.emailLimitHit(null)).toBe(false);
    expect(limit.emailLimitHit('boom')).toBe(false);
  });
});
