/**
 * Sent with every page of the web app. There is no script rule in the policy on purpose: the language boot script
 * and Next.js use inline scripts, so a strict one would need a fresh nonce on every request.
 */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  // Browsers that have seen the site once refuse to open it over plain HTTP again.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Voice typing needs the microphone.
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
];

module.exports = { securityHeaders };
