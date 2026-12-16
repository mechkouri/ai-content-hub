/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { readWritten, addWritten, writtenKey } = require('../../web/src/lib/written') as {
  writtenKey: (kind: string, url: string, locale: string, keyword?: string) => string;
  readWritten: (text: string | null, key: string) => unknown;
  addWritten: (text: string | null, key: string, value: unknown) => Record<string, unknown>;
};
const { savedInput } = require('./strategy/saved.service') as {
  savedInput: { safeParse: (v: unknown) => { success: boolean } };
};

describe('texts the app already wrote', () => {
  const key = writtenKey('title', 'https://x.test/a', 'fr', 'plan');

  it('are found again for the same page, language and search only', () => {
    const text = JSON.stringify(addWritten(null, key, { titles: ['A'] }));
    expect(readWritten(text, key)).toEqual({ titles: ['A'] });
    expect(readWritten(text, writtenKey('title', 'https://x.test/a', 'en', 'plan'))).toBeNull();
    expect(readWritten(text, writtenKey('faq', 'https://x.test/a', 'fr', 'plan'))).toBeNull();
    expect(readWritten(text, writtenKey('title', 'https://x.test/a', 'fr'))).toBeNull();
  });

  it('keeps only the newest twenty, and a rewrite counts as new', () => {
    let text: string | null = null;
    for (let i = 0; i < 20; i++) text = JSON.stringify(addWritten(text, `k${i}`, i));
    text = JSON.stringify(addWritten(text, 'k0', 'again'));
    text = JSON.stringify(addWritten(text, 'new', 1));
    expect(Object.keys(JSON.parse(text))).toHaveLength(20);
    expect(readWritten(text, 'k0')).toBe('again');
    expect(readWritten(text, 'k1')).toBeNull();
  });

  it('survive a damaged copy', () => {
    expect(readWritten('not json', key)).toBeNull();
    expect(readWritten('null', key)).toBeNull();
    expect(addWritten('[1]', key, 1)).toEqual({ [key]: 1 });
  });

  it('are accepted by the account', () => {
    expect(savedInput.safeParse({ key: 'written', value: '{}' }).success).toBe(true);
  });
});
