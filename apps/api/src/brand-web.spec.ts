/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { BRAND } = require('../../web/src/lib/brand') as {
  BRAND: { name: string; tagline: string };
};
const { MAINTENANCE_TEXT } = require('../../web/src/lib/maintenance') as {
  MAINTENANCE_TEXT: Record<string, { body: string }>;
};
const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

describe('product brand', () => {
  it('has a short name and a tagline', () => {
    expect(BRAND.name).toBe('Lumora');
    expect(BRAND.tagline.length).toBeGreaterThan(3);
  });

  it('is used on the maintenance page in every language', () => {
    for (const l of ['en', 'fr', 'ar']) expect(MAINTENANCE_TEXT[l].body).toContain(BRAND.name);
  });

  it('leaves no old product name in the visible texts', () => {
    const dir = path.join(__dirname, '../../web/src/lib/i18n');
    const text = fs.readFileSync(path.join(dir, 'messages.ts'), 'utf8');
    expect(text).not.toContain('AI Content Hub');
  });

  it('ships a favicon with the logo mark', () => {
    const icon = fs.readFileSync(path.join(__dirname, '../../web/src/app/icon.svg'), 'utf8');
    expect(icon).toContain('<svg');
    expect(icon).toContain('linearGradient');
  });
});
