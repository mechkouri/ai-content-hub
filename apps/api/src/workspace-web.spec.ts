/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { nameMatches, newNameOk } = require('../../web/src/lib/workspace') as {
  nameMatches: (typed: string, name: string) => boolean;
  newNameOk: (typed: string, current?: string) => boolean;
};

describe('workspace settings', () => {
  it('unlocks deleting only when the exact name is typed', () => {
    expect(nameMatches(' Normes HACCP ', 'Normes HACCP')).toBe(true);
    expect(nameMatches('normes haccp', 'Normes HACCP')).toBe(false);
    expect(nameMatches('', '')).toBe(false);
  });

  it('accepts a name of two letters or more that is actually new', () => {
    expect(newNameOk('Ab')).toBe(true);
    expect(newNameOk(' A ')).toBe(false);
    expect(newNameOk('Acme ', 'Acme')).toBe(false);
    expect(newNameOk('Acme 2', 'Acme')).toBe(true);
    expect(newNameOk('x'.repeat(101))).toBe(false);
  });
});

describe('leaving', () => {
  const { canLeave } = require('../../web/src/lib/workspace') as {
    canLeave: (role: string, members?: number) => boolean;
  };

  it('is not offered to the only person in an organization they own', () => {
    expect(canLeave('OWNER', 1)).toBe(false);
    expect(canLeave('OWNER', 2)).toBe(true);
    expect(canLeave('EDITOR', 1)).toBe(true);
    // Unknown size (a list remembered from before): offer it, the server still decides.
    expect(canLeave('OWNER')).toBe(true);
  });
});
