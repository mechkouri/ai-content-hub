/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { MOBILE_TABS, activeMobileTab } = require('../../web/src/lib/mobile-nav') as {
  MOBILE_TABS: { href: string; label: string }[];
  activeMobileTab: (pathname: string) => string | null;
};

describe('mobile bottom bar', () => {
  it('has four pages, so the centre button and the menu fit on a phone', () => {
    expect(MOBILE_TABS.map((t) => t.href)).toEqual([
      '/dashboard',
      '/studio',
      '/calendar',
      '/design',
    ]);
  });

  it('marks the page you are on, including its sub-pages', () => {
    expect(activeMobileTab('/dashboard')).toBe('/dashboard');
    expect(activeMobileTab('/studio/abc-123')).toBe('/studio');
    expect(activeMobileTab('/calendar')).toBe('/calendar');
  });

  it('marks nothing on pages that are only in the menu', () => {
    expect(activeMobileTab('/seo')).toBeNull();
    expect(activeMobileTab('/settings/account')).toBeNull();
  });

  it('does not confuse similar prefixes', () => {
    expect(activeMobileTab('/studio-old')).toBeNull();
    expect(activeMobileTab('/designs')).toBeNull();
  });
});
