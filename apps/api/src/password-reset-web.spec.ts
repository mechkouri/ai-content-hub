export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/password-reset') as {
  resetAddress: (origin: string) => string;
  linkFailed: (hash: string, search: string) => boolean;
  passwordProblem: (password: string, again: string) => string | null;
};

describe('choosing a new password', () => {
  it('brings the person back to the reset page of the same site', () => {
    expect(lib.resetAddress('https://app.example.com/')).toBe(
      'https://app.example.com/reset-password',
    );
  });

  it('recognises a used or expired link', () => {
    expect(lib.linkFailed('#error=access_denied&error_code=otp_expired', '')).toBe(true);
    expect(lib.linkFailed('', '?error=server_error')).toBe(true);
    expect(lib.linkFailed('#access_token=abc&type=recovery', '')).toBe(false);
    expect(lib.linkFailed('', '')).toBe(false);
  });

  it('asks for at least 8 characters typed the same twice', () => {
    expect(lib.passwordProblem('short', 'short')).toBe('short');
    expect(lib.passwordProblem('long enough', 'long enougH')).toBe('different');
    expect(lib.passwordProblem('long enough', 'long enough')).toBeNull();
  });
});
