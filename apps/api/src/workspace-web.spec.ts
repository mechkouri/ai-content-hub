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
