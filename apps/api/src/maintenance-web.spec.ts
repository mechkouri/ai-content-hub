export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../web/src/lib/maintenance') as {
  isMaintenance: (value: string | undefined) => boolean;
  MAINTENANCE_TEXT: Record<'en' | 'fr' | 'ar', { title: string; body: string }>;
};

describe('maintenance mode', () => {
  it('is on only when the switch says so', () => {
    for (const on of ['1', 'true', 'TRUE', 'on', 'yes', ' 1 '])
      expect(lib.isMaintenance(on)).toBe(true);
    for (const off of [undefined, '', '0', 'false', 'off', 'no', 'maybe']) {
      expect(lib.isMaintenance(off)).toBe(false);
    }
  });

  it('says the same thing in English, French and Arabic', () => {
    for (const l of ['en', 'fr', 'ar'] as const) {
      expect(lib.MAINTENANCE_TEXT[l].title.length).toBeGreaterThan(5);
      expect(lib.MAINTENANCE_TEXT[l].body.length).toBeGreaterThan(20);
    }
    expect(/[\u0600-\u06FF]/.test(lib.MAINTENANCE_TEXT.ar.title)).toBe(true);
    expect(lib.MAINTENANCE_TEXT.fr.title).not.toBe(lib.MAINTENANCE_TEXT.en.title);
  });
});
