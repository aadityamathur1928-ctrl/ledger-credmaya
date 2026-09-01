import { describe, it, expect } from 'vitest';
import { rateLimit, clientKey } from '@/lib/rate-limit';

const key = () => `test-${Math.random()}`;

describe('rate limiting', () => {
  it('allows up to the limit and blocks beyond it', () => {
    const k = key();
    for (let i = 0; i < 5; i++) expect(rateLimit(k, 5).limited, `call ${i + 1}`).toBe(false);
    expect(rateLimit(k, 5).limited).toBe(true);
  });

  it('reports how long to wait', () => {
    const k = key();
    for (let i = 0; i < 3; i++) rateLimit(k, 3);
    const blocked = rateLimit(k, 3);
    expect(blocked.limited).toBe(true);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.retryAfter).toBeLessThanOrEqual(60);
  });

  it('tracks callers independently', () => {
    const a = key();
    const b = key();
    for (let i = 0; i < 5; i++) rateLimit(a, 5);
    expect(rateLimit(a, 5).limited).toBe(true);
    expect(rateLimit(b, 5).limited).toBe(false);
  });

  it('expires hits once the window passes', async () => {
    const k = key();
    const window = 20;
    for (let i = 0; i < 3; i++) rateLimit(k, 3, window);
    expect(rateLimit(k, 3, window).limited).toBe(true);

    await new Promise((r) => setTimeout(r, window + 10));
    // The window has elapsed, so the earlier hits no longer count.
    expect(rateLimit(k, 3, window).limited).toBe(false);
  });
});

describe('client identification', () => {
  const req = (headers: Record<string, string>) => new Request('http://x', { headers });

  it('trusts a platform-set header over a client-supplied one', () => {
    // x-forwarded-for is client-controlled; the platform header is not.
    const r = req({ 'x-vercel-forwarded-for': '1.1.1.1', 'x-forwarded-for': '9.9.9.9' });
    expect(clientKey(r)).toBe('1.1.1.1');
  });

  it('namespaces an untrusted forwarded-for so it cannot impersonate a trusted key', () => {
    const spoofed = clientKey(req({ 'x-forwarded-for': '1.1.1.1' }));
    const trusted = clientKey(req({ 'x-vercel-forwarded-for': '1.1.1.1' }));
    expect(spoofed).not.toBe(trusted);
    expect(spoofed).toBe('xff:1.1.1.1');
  });

  it('takes the first hop from a comma-separated chain', () => {
    expect(clientKey(req({ 'x-vercel-forwarded-for': '1.1.1.1, 2.2.2.2' }))).toBe('1.1.1.1');
  });

  it('falls back to a constant when no header is present', () => {
    expect(clientKey(req({}))).toBe('unknown');
  });
});
