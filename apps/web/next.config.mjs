import headersModule from './security-headers.js';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: headersModule.securityHeaders }];
  },
};
export default nextConfig;
