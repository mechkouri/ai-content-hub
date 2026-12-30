import { readFileSync } from 'fs';
import { dirname } from 'path';

export {};

const { securityHeaders } = require('../../web/security-headers');

const headers: Record<string, string> = Object.fromEntries(
  securityHeaders.map((h: { key: string; value: string }) => [h.key, h.value]),
);

/** The version of a package as the upload and body parsing code really loads it. */
function loadedBy(from: string, name: string): number[] {
  const paths = [dirname(require.resolve(from))];
  const file = require.resolve(`${name}/package.json`, { paths });
  return JSON.parse(readFileSync(file, 'utf8')).version.split('.').map(Number);
}
const atLeast = (have: number[], want: number[]) =>
  want.reduce((r, w, i) => r || Math.sign(have[i] - w), 0) >= 0;

describe('web app protections', () => {
  it('cannot be shown inside another site', () => {
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(headers['Content-Security-Policy']).toContain("object-src 'none'");
    expect(headers['Content-Security-Policy']).toContain("base-uri 'self'");
  });

  it('is only ever opened over HTTPS', () => {
    expect(headers['Strict-Transport-Security']).toMatch(/^max-age=\d{7,}; includeSubDomains/);
  });

  it('does not leak addresses or guess file types', () => {
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('keeps the microphone for voice typing and refuses camera and location', () => {
    expect(headers['Permissions-Policy']).toBe('camera=(), geolocation=(), microphone=(self)');
  });
});

describe('packages with known holes', () => {
  it('loads a fixed upload parser and body parser', () => {
    expect(atLeast(loadedBy('@nestjs/platform-express', 'multer'), [2, 5, 0])).toBe(true);
    expect(atLeast(loadedBy('@nestjs/platform-express', 'body-parser'), [1, 20, 9])).toBe(true);
  });
});
