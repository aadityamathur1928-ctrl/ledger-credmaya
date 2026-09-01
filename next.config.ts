import type { NextConfig } from 'next';

/**
 * Security headers.
 *
 * This is a financial application, so the two that matter most are framing (a ledger
 * must not be embeddable in someone else's page — clickjacking) and a CSP that stops
 * an injected script from exfiltrating what is on screen.
 *
 * The CSP allows 'unsafe-inline' for styles because Next injects inline <style> tags,
 * and 'unsafe-inline' for scripts because Next's bootstrap is inline. A production
 * deployment would move to nonce-based CSP via middleware; that is a real gap and is
 * named as such in the README rather than papered over.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // The Anthropic call happens server-side; the browser never talks to it directly.
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

const nextConfig: NextConfig = {
  // Don't advertise the framework version to a scanner.
  poweredByHeader: false,

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: CSP },
          // Redundant with frame-ancestors, but covers older browsers.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      {
        // A financial API response must never be cached by a proxy or the browser.
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
          { key: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
    ];
  },
};

export default nextConfig;
