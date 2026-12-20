/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { messageKey } = require('../../web/src/lib/check-message') as {
  messageKey: (c: { id: string; ok: boolean; params?: Record<string, number | string> }) => string;
};

describe('which message a check shows', () => {
  it('says "none" instead of "0 …" when a check with the goal of none passes', () => {
    for (const id of ['heading-length', 'heading-unique', 'repeated-ideas']) {
      expect(messageKey({ id, ok: true, params: { n: 0 } })).toBe(`seo.${id}.none`);
    }
  });

  it('keeps the usual message when the check fails or has another goal', () => {
    expect(messageKey({ id: 'repeated-ideas', ok: false, params: { n: 2 } })).toBe(
      'seo.repeated-ideas',
    );
    expect(messageKey({ id: 'structure', ok: true, params: { n: 0 } })).toBe('seo.structure');
    expect(messageKey({ id: 'faq', ok: true })).toBe('seo.faq');
  });
});
